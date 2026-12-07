// Reads real files with the real ffmpeg the product ships (ffmpeg-static),
// made here from test patterns: nothing is fetched from anywhere. Where the
// binary is not installed, the tests that need it are skipped and say so.

import { execFile, execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import ffmpegPath from "ffmpeg-static";
import { fingerprintBytes } from "./fingerprint";
import { MEASURE_LIMITS } from "./measure";
import { box, join as glue, moov, openBox, wholeMp4, wholeMp4DescribedLast, zeros } from "./mp4Fixture";
import { BLEND } from "./blends";
import { TEXT, textFrameSize } from "./textChanges";
import { planFrames } from "./framePlan";
import { BLEND_PASS, TEXT_PASS, READER_VERSION, READ_LIMITS, READ_MAX_MS, READ_NOTES, READ_STILLS, STILLS_AGAIN_MAX_MS, STILLS_NOTES, VOICE_PASS, readVideoFile, readingInput, stillsOfFile } from "./readFile";
import { VOICE_READ_RATE } from "@/lib/voiceRead";
import { STILL_LIMITS, wholeJpeg } from "@/lib/videoObservations/stills";
import { dnaVideoInput } from "./types";
import { measurements } from "./types";

const bin = (ffmpegPath as unknown as string | null) || null;
const withFfmpeg = it.skipIf(!bin);
const URL_OK = "https://scontent.cdninstagram.com/v/TEST.mp4";
let dir = "";
// The reader makes its folders in the system's temp folder. These tests count them, so this run gets a temp
// folder of its own: another run of the same tests at the same time (another copy of the repo) is not counted.
const TEMP_BEFORE = process.env.TMPDIR;
const OWN_TEMP = mkdtempSync(join(tmpdir(), "dna-own-temp-"));
process.env.TMPDIR = OWN_TEMP;
const made: Record<string, Uint8Array> = {};

const serve = (body: Uint8Array | null, init: { status?: number; headers?: Record<string, string> } = {}) =>
  (async () => new Response(body as BodyInit | null, { status: init.status ?? 200, headers: init.headers })) as unknown as typeof fetch;
const tempFolders = () => readdirSync(tmpdir()).filter((n) => n.startsWith("dna-read-")).length;

beforeAll(() => {
  if (!bin) return;
  dir = mkdtempSync(join(tmpdir(), "dna-test-"));
  const make = (name: string, args: string[]) => { execFileSync(bin, ["-hide_banner", "-loglevel", "error", ...args, "-y", join(dir, name)]); made[name] = new Uint8Array(readFileSync(join(dir, name))); };
  const picture = ["-f", "lavfi", "-i", "color=c=red:s=180x320:d=2:r=30", "-f", "lavfi", "-i", "color=c=blue:s=180x320:d=2:r=30"];
  // Red for two seconds, then blue for two: one cut at 2 s. A tone for the first second, then three of silence.
  make("cut.mp4", [...picture, "-f", "lavfi", "-i", "sine=frequency=440:duration=1", "-filter_complex", "[0:v][1:v]concat=n=2:v=1:a=0[v];[2:a]apad=whole_dur=4[a]", "-map", "[v]", "-map", "[a]", "-t", "4", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac"]);
  // Two different pictures, the first mixed into the second over half a second from 2 s: no frame where the picture changes all at once.
  make("dissolve.mp4", ["-f", "lavfi", "-i", "testsrc2=s=180x320:r=30:d=2.5", "-f", "lavfi", "-i", "smptebars=s=180x320:r=30:d=2.5", "-filter_complex", "[0:v][1:v]xfade=transition=fade:duration=0.5:offset=2[v]", "-map", "[v]", "-c:v", "libx264", "-pix_fmt", "yuv420p"]);
  // A busy moving test pattern with a line of light and dark strokes laid over it from 3 s: made-up text that
  // appears inside a shot (the pattern's own clock in its corner changes too, faster than text is looked for).
  make("caption.mp4", ["-f", "lavfi", "-i", "testsrc2=s=360x640:r=30:d=8", "-f", "lavfi", "-i", "color=c=black:s=240x24:r=30:d=8", "-filter_complex", "[1:v]format=gray,geq=lum='if(lt(mod(X\\,8)\\,3)\\,235\\,16)'[s];[0:v][s]overlay=60:500:enable='gte(t,3)'[v]", "-map", "[v]", "-c:v", "libx264", "-pix_fmt", "yuv420p"]);
  make("silent.mp4", [...picture, "-filter_complex", "[0:v][1:v]concat=n=2:v=1:a=0[v]", "-map", "[v]", "-c:v", "libx264", "-pix_fmt", "yuv420p"]);
  make("tone.m4a", ["-f", "lavfi", "-i", "sine=frequency=440:duration=2", "-c:a", "aac"]);
  // The same picture with a sound track that stops after 0.3 s.
  make("shortsound.mp4", [...picture, "-f", "lavfi", "-i", "sine=frequency=440:duration=0.3", "-filter_complex", "[0:v][1:v]concat=n=2:v=1:a=0[v]", "-map", "[v]", "-map", "2:a", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac"]);
  // Two pictures in one file: a wide grey one first, then the red-to-blue one, which is the one marked as the default.
  make("twopics.mp4", ["-f", "lavfi", "-i", "color=c=gray:s=320x180:d=4:r=25", ...picture, "-filter_complex", "[1:v][2:v]concat=n=2:v=1:a=0[v]", "-map", "0:v", "-map", "[v]", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-disposition:v:0", "0", "-disposition:v:1", "default"]);
  // Two seconds of picture under four seconds of sound.
  make("longsound.mp4", ["-f", "lavfi", "-i", "color=c=red:s=180x320:d=2:r=30", "-f", "lavfi", "-i", "sine=frequency=440:duration=4", "-map", "0:v", "-map", "1:a", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac"]);
  // Five frames a second: three seconds of red, three of blue.
  make("slow.mp4", ["-f", "lavfi", "-i", "color=c=red:s=180x320:d=3:r=5", "-f", "lavfi", "-i", "color=c=blue:s=180x320:d=3:r=5", "-filter_complex", "[0:v][1:v]concat=n=2:v=1:a=0[v]", "-map", "[v]", "-c:v", "libx264", "-pix_fmt", "yuv420p"]);
  // The same picture as a stream format, which does not state its length apart from its data.
  make("stream.ts", [...picture, "-filter_complex", "[0:v][1:v]concat=n=2:v=1:a=0[v]", "-map", "[v]", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-f", "mpegts"]);
  // The same picture written in fragments, whole, and cut off just before its second fragment (which every tool reads as a shorter, whole video).
  make("fragments.mp4", ["-f", "lavfi", "-i", "testsrc2=s=180x320:d=6:r=30", "-c:v", "libx264", "-g", "30", "-pix_fmt", "yuv420p", "-movflags", "+frag_keyframe+empty_moov"]);
  const second = (() => { const b = Buffer.from(made["fragments.mp4"]); const a = b.indexOf("moof"); return b.indexOf("moof", a + 4) - 4; })();
  made["fragments-cut.mp4"] = made["fragments.mp4"].slice(0, second);
  // Fragments the usual way: the description holds the first samples and a mark that fragments follow. Whole, and
  // cut just before its first fragment, where no fragment box is left in the file at all.
  make("fragments-usual.mp4", ["-f", "lavfi", "-i", "testsrc2=s=180x320:d=6:r=30", "-c:v", "libx264", "-g", "30", "-pix_fmt", "yuv420p", "-movflags", "+frag_keyframe"]);
  made["fragments-usual-cut.mp4"] = made["fragments-usual.mp4"].slice(0, Buffer.from(made["fragments-usual.mp4"]).indexOf("moof") - 4);
  // A larger file with its index at the front, then cut off part way, and one whose picture data is blanked.
  make("big.mp4", ["-f", "lavfi", "-i", "testsrc2=s=180x320:d=6:r=30", "-vf", "noise=alls=40:allf=t", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-movflags", "+faststart"]);
  made["cutoff.mp4"] = made["big.mp4"].slice(0, Math.floor(made["big.mp4"].byteLength * 0.45));
  // The same file cut exactly after its description: every box that is left fits, and there is no media at all.
  made["headeronly.mp4"] = made["big.mp4"].slice(0, Buffer.from(made["big.mp4"]).indexOf("mdat") - 4);
  // Plain pictures whose look is known, three seconds each, with a steady tone; and one under digital silence.
  const flat = (name: string, colour: string, extra: string[] = []) => make(name, ["-f", "lavfi", "-i", `color=c=${colour}:s=180x320:d=3:r=30`, "-f", "lavfi", "-i", "sine=frequency=440:duration=3", "-map", "0:v", "-map", "1:a", "-c:v", "libx264", "-pix_fmt", "yuv420p", ...extra, "-c:a", "aac"]);
  for (const c of ["white", "black", "gray", "red", "blue"]) flat(`${c}.mp4`, c);
  // A dark grey (a tenth of the way from black to white) kept in the broadcast range, and the same grey kept in
  // the full range of values and marked as such: one picture, stored as different numbers.
  flat("dim.mp4", "0x1a1a1a");
  flat("dim-full.mp4", "0x1a1a1a", ["-vf", "scale=out_range=full", "-color_range", "pc", "-pix_fmt", "yuvj420p"]);
  flat("white-full.mp4", "white", ["-vf", "scale=out_range=full", "-color_range", "pc", "-pix_fmt", "yuvj420p"]);
  make("hush.mp4", ["-f", "lavfi", "-i", "color=c=gray:s=180x320:d=3:r=30", "-f", "lavfi", "-i", "anullsrc=r=44100:cl=mono", "-map", "0:v", "-map", "1:a", "-t", "3", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac"]);
  // A quiet tone and a loud one: the same picture, the sound 20 dB apart.
  for (const [name, vol] of [["quiet.mp4", "0.05"], ["loud.mp4", "0.5"]] as const) make(name, ["-f", "lavfi", "-i", "color=c=gray:s=180x320:d=3:r=30", "-f", "lavfi", "-i", "sine=frequency=440:duration=3", "-map", "0:v", "-map", "1:a", "-af", `volume=${vol}/0.125`, "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac"]);
  // One test pattern stored two ways, each file saying which matrix it uses.
  for (const [name, matrix, tag] of [["m709.mp4", "bt709", "bt709"], ["m601.mp4", "bt601", "smpte170m"]] as const) make(name, ["-f", "lavfi", "-i", "testsrc2=s=320x240:r=30:d=3", "-vf", `scale=out_color_matrix=${matrix}:out_range=tv,format=yuv420p`, "-colorspace", tag, "-color_primaries", tag, "-color_trc", tag, "-c:v", "libx264"]);
  // Four seconds of picture under ten seconds of sound.
  make("partpic.mp4", ["-f", "lavfi", "-i", "color=c=red:s=160x120:d=4:r=10", "-f", "lavfi", "-i", "sine=f=440:d=10", "-map", "0:v", "-map", "1:a", "-t", "10", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac"]);
  // A third of a second of picture under a loud tone of the same length.
  make("blip.mp4", ["-f", "lavfi", "-i", "testsrc2=s=160x120:r=30:d=0.3", "-f", "lavfi", "-i", "sine=f=1000:d=0.3:sample_rate=48000,volume=4", "-map", "0", "-map", "1", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest"]);
  // For the speech and music detectors, eight seconds each under one grey picture: a steady tone; noise; and a
  // made-up sound built to look like speech to the speech detector (syllables of 0.18 s whose pitch glides down
  // from 160 Hz, a gap after each). It is not speech, and nothing here claims it is.
  const heard = (name: string, src: string) => make(name, ["-f", "lavfi", "-i", "color=c=gray:s=160x120:d=8:r=10", "-f", "lavfi", "-i", src, "-map", "0:v", "-map", "1:a", "-t", "8", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac"]);
  heard("tone8.mp4", "sine=frequency=220:duration=8");
  heard("noise8.mp4", "anoisesrc=d=8:c=white:a=0.3:seed=7");
  heard("glide.mp4", "aevalsrc=0.3*lt(mod(t\\,0.25)\\,0.18)*sin(PI*mod(t\\,0.25)/0.18)*sin(2*PI*(160*mod(t\\,0.25)-125*mod(t\\,0.25)^2)):s=16000:d=8");
  const blank = new Uint8Array(made["big.mp4"]);
  const at = Buffer.from(blank).indexOf("mdat");
  blank.fill(0, at + 8);
  made["blank.mp4"] = blank;
}, 60_000);
afterAll(() => {
  if (dir) rmSync(dir, { recursive: true, force: true });
  if (TEMP_BEFORE === undefined) delete process.env.TMPDIR; else process.env.TMPDIR = TEMP_BEFORE;
  rmSync(OWN_TEMP, { recursive: true, force: true });
});

describe("reading a video's file", () => {
  withFfmpeg("measures a real file: its length, frame, rate, cut, silence and fingerprint", async () => {
    const before = tempFolders();
    const r = await readVideoFile(URL_OK, { fetchImpl: serve(made["cut.mp4"]), bin });
    if (!r.ok) throw new Error(r.detail);
    const m = r.data.measurements;
    expect(measurements.safeParse(m).success).toBe(true);
    expect(m).toMatchObject({ width: 180, height: 320, aspect: "9:16", fps: 30, cuts: 1, cutTimes: [2], openingShotSec: 2, hasAudio: true });
    expect(m.durationSec).toBeGreaterThanOrEqual(4);
    expect(m.durationSec).toBeLessThan(4.2);
    // Three of four seconds are silent.
    expect(m.silenceShare).toBeGreaterThan(0.65);
    expect(m.silenceShare).toBeLessThan(0.85);
    // Speech and music are judged by the detectors, kept under names that say so, and never as a measured share or presence.
    expect("speechShare" in m || "musicPresent" in m).toBe(false);
    expect([typeof m.speechLikely, typeof m.musicLikely]).toEqual(["boolean", "boolean"]);
    // Dissolves were looked for and there is none: the one change of shot is a cut.
    expect([m.blendTimes, m.blendSec]).toEqual([[], []]);
    expect(r.data.limitations).toEqual(expect.arrayContaining([MEASURE_LIMITS.joinsAndBlends, MEASURE_LIMITS.speech, MEASURE_LIMITS.music]));
    expect(r.data.limitations).not.toContain(MEASURE_LIMITS.joins);
    expect(r.data.had).toEqual({ footage: true, audio: true });
    expect(r.data.status).toBe("completed");
    expect(r.data.fingerprint).toBe(fingerprintBytes(made["cut.mp4"]));
    // As the store keeps it: a row holding this reading passes the store's own schema.
    const input = readingInput(r.data, "2026-12-02T15:00:00.000Z");
    expect(input).toMatchObject({ status: "completed", analysisVersion: READER_VERSION, at: "2026-12-02T15:00:00.000Z", fingerprint: r.data.fingerprint });
    expect(dnaVideoInput.safeParse({ origin: "connected", platform: "instagram", sourceRef: "TEST-1", availability: { metadata: true, thumbnail: false, footage: true, audio: true, transcript: false }, fingerprint: input.fingerprint, analysisStatus: input.status, analysisVersion: input.analysisVersion, analyzedAt: input.at, measurements: input.measurements, limitations: input.limitations, cost: input.cost }).success).toBe(true);
    expect(r.data.cost.bytes).toBe(made["cut.mp4"].byteLength);
    expect(Object.keys(r.data.cost).sort()).toEqual(["bytes", "seconds"]);
    // The file is gone when the call returns.
    expect(tempFolders()).toBe(before);
  }, 60_000);

  withFfmpeg("measures how a real picture looks: plain pictures come out as what they are", async () => {
    const look = async (name: string) => {
      const r = await readVideoFile(URL_OK, { fetchImpl: serve(made[name]), bin });
      if (!r.ok) throw new Error(`${name}: ${r.detail}`);
      expect(measurements.safeParse(r.data.measurements).success, name).toBe(true);
      expect([name, r.data.status, r.data.limitations.includes(MEASURE_LIMITS.look)]).toEqual([name, "completed", true]);
      return r.data.measurements;
    };
    const near = (got: number | undefined, want: number, by: number, what: string) => { expect(got, what).toBeGreaterThanOrEqual(want - by); expect(got, what).toBeLessThanOrEqual(want + by); };
    const [white, black, gray, red, blue, full] = [await look("white.mp4"), await look("black.mp4"), await look("gray.mp4"), await look("red.mp4"), await look("blue.mp4"), await look("white-full.mp4")];
    // Three seconds at two frames a second.
    for (const m of [white, black, gray, red, blue, full]) expect(m.lookFrames).toBe(6);
    near(white.brightness, 1, 0.03, "white is as bright as the range goes");
    near(black.brightness, 0, 0.03, "black is as dark as it goes");
    near(gray.brightness, 0.5, 0.05, "grey is in the middle");
    // The same white kept in the full range is still white, and the same dark grey measures the same in either
    // range: read as stored, the full-range one would come out near 0.04.
    near(full.brightness, 1, 0.03, "full-range white");
    const [dim, dimFull] = [await look("dim.mp4"), await look("dim-full.mp4")];
    near(dim.brightness, 0.1, 0.02, "dark grey, broadcast range");
    near(dimFull.brightness, 0.1, 0.02, "dark grey, full range");
    // No colour in white, black or grey; a flat picture has no contrast.
    for (const [name, m] of [["white", white], ["black", black], ["gray", gray], ["full", full]] as const) {
      near(m.saturation, 0, 0.03, `${name} saturation`);
      near(m.warmth, 0, 0.03, `${name} warmth`);
      near(m.contrast, 0, 0.03, `${name} contrast`);
    }
    // Red is warm, blue is cold, both strongly coloured, and red is the brighter of the two. Neither is held at
    // the top of the scale: a pure colour is about seven tenths of the strongest the range can hold.
    expect(red.warmth).toBeGreaterThan(0.5);
    expect(blue.warmth).toBeLessThan(-0.4);
    for (const m of [red, blue]) { expect(m.saturation!).toBeGreaterThan(0.65); expect(m.saturation!).toBeLessThan(0.8); }
    // The same test pattern stored with the BT.709 matrix and with the BT.601 one, each saying which: one picture, one look.
    const [hd, sd] = [await look("m709.mp4"), await look("m601.mp4")];
    for (const k of ["brightness", "contrast", "saturation", "warmth"] as const) near(sd[k], hd[k]!, 0.015, `${k}, BT.601 against BT.709`);
    expect(hd.contrast!).toBeGreaterThan(0.8);
    expect(red.brightness!).toBeGreaterThan(blue.brightness!);
    // Half red, half blue: between the two, and the light and dark halves do not make "contrast" (that is within a frame).
    const cut = await look("cut.mp4");
    expect(cut.lookFrames).toBe(8);
    expect(cut.warmth!).toBeLessThan(red.warmth!);
    expect(cut.warmth!).toBeGreaterThan(blue.warmth!);
    near(cut.brightness, (red.brightness! + blue.brightness!) / 2, 0.03, "half red, half blue");
    near(cut.contrast, 0, 0.03, "flat frames");
  }, 120_000);

  withFfmpeg("a real file whose picture stops part way through the video has no look of the video's", async () => {
    const r = await readVideoFile(URL_OK, { fetchImpl: serve(made["partpic.mp4"]), bin });
    if (!r.ok) throw new Error(r.detail);
    const m = r.data.measurements;
    expect(m.durationSec).toBeGreaterThan(9.9);
    // The cuts are said to be of the first four seconds only, and for the same reason no brightness or colour is given.
    expect([r.data.status, m.cutScanSec, "brightness" in m, "lookFrames" in m]).toEqual(["partial", 4, false, false]);
    expect(r.data.limitations.some((l) => /^The picture runs for 4 of the video's 10(\.\d+)? seconds, so its brightness and colour were not measured as the video's\.$/.test(l))).toBe(true);
    expect(r.data.limitations).not.toContain(MEASURE_LIMITS.look);
    // The sound does cover the video, and is measured.
    expect(m.loudnessLufs).toBeLessThan(0);
  }, 60_000);

  withFfmpeg("measures how loud real sound is, and says when there is nothing loud enough to measure", async () => {
    const read = async (name: string) => { const r = await readVideoFile(URL_OK, { fetchImpl: serve(made[name]), bin }); if (!r.ok) throw new Error(`${name}: ${r.detail}`); return r.data; };
    const [quiet, loud, hush, none] = [await read("quiet.mp4"), await read("loud.mp4"), await read("hush.mp4"), await read("silent.mp4")];
    // A steady tone: 20 dB apart going in, 20 LU apart measured, with next to no range.
    const [q, l] = [quiet.measurements, loud.measurements];
    expect(l.loudnessLufs! - q.loudnessLufs!).toBeGreaterThan(19);
    expect(l.loudnessLufs! - q.loudnessLufs!).toBeLessThan(21);
    expect(l.loudnessLufs!).toBeGreaterThan(-12);
    expect(l.loudnessLufs!).toBeLessThan(-3);
    expect("loudnessRangeLu" in l).toBe(false);
    expect(l.truePeakDb!).toBeGreaterThan(l.loudnessLufs!);
    expect(l.truePeakDb!).toBeLessThanOrEqual(1);
    // A sound track of nothing: the share of silence is all of it, and no loudness is made up for it.
    expect([hush.measurements.silenceShare, "loudnessLufs" in hush.measurements, hush.limitations.includes(READ_NOTES.noLoudness), hush.status]).toEqual([1, false, true, "completed"]);
    // A loud tone too short for the measure to work on: no loudness, and the reading does not call it quiet.
    const blip = await read("blip.mp4");
    expect(["loudnessLufs" in blip.measurements, blip.limitations.includes(READ_NOTES.noLoudness)]).toEqual([false, true]);
    expect(READ_NOTES.noLoudness).toMatch(/shorter than the 0\.4 seconds .* or nothing in it is loud enough/);
    // A picture that short still gives a frame to measure.
    expect(blip.measurements.lookFrames).toBe(1);
    // No sound track: nothing asked, nothing said about loudness.
    expect(["loudnessLufs" in none.measurements, none.limitations.includes(READ_NOTES.noLoudness), none.limitations.includes(READ_NOTES.loudNotRead)]).toEqual([false, false, false]);
    // The look pass and the loudness pass stopped at once: each is said, neither is guessed, and the rest stands.
    const hurried = await readVideoFile(URL_OK, { fetchImpl: serve(made["loud.mp4"]), bin, limits: { lookMs: 1, loudMs: 1 } });
    if (!hurried.ok) throw new Error(hurried.detail);
    expect(["brightness" in hurried.data.measurements, "loudnessLufs" in hurried.data.measurements]).toEqual([false, false]);
    expect(hurried.data.limitations).toEqual(expect.arrayContaining([READ_NOTES.lookStopped, READ_NOTES.loudNotRead]));
    expect([hurried.data.status, hurried.data.measurements.cuts]).toEqual(["completed", 0]);
    expect(hurried.data.measurements.silenceShare).toBeLessThan(0.05);
  }, 120_000);

  withFfmpeg("judges real sound for speech and music, keeps the judgements under names that say they are likelihoods, and says what they are", async () => {
    const read = async (name: string) => { const r = await readVideoFile(URL_OK, { fetchImpl: serve(made[name]), bin }); if (!r.ok) throw new Error(`${name}: ${r.detail}`); return r.data; };
    const [tone, noise, glide, hush] = [await read("tone8.mp4"), await read("noise8.mp4"), await read("glide.mp4"), await read("hush.mp4")];
    for (const [name, r] of [["tone", tone], ["noise", noise], ["glide", glide], ["hush", hush]] as const) {
      expect(measurements.safeParse(r.measurements).success, name).toBe(true);
      expect(r.limitations, name).toEqual(expect.arrayContaining([MEASURE_LIMITS.speech, MEASURE_LIMITS.music]));
      expect(r.status, name).toBe("completed");
    }
    // A steady tone: no voice; and music likely, because the music detector scores a steady tonal sound as music (its
    // own rule, and what the note on every reading says).
    expect(tone.measurements).toMatchObject({ speechLikely: false, musicLikely: true });
    // Noise and digital silence: neither.
    expect(noise.measurements).toMatchObject({ speechLikely: false, musicLikely: false });
    expect(hush.measurements).toMatchObject({ speechLikely: false, speechGlideShare: 0, musicLikely: false, musicScore: 0 });
    // The made-up gliding sound is what the speech detector calls speech; it is a test signal, not a voice.
    expect(glide.measurements.speechLikely).toBe(true);
    expect(glide.measurements.speechGlideShare!).toBeGreaterThanOrEqual(0.08);
    // A file with no sound track: nothing judged and nothing said about it beyond that.
    const none = await read("silent.mp4");
    expect(["speechLikely" in none.measurements, "musicLikely" in none.measurements, none.limitations.includes(MEASURE_LIMITS.speech)]).toEqual([false, false, false]);
  }, 120_000);

  withFfmpeg("a file with no sound track says so and measures nothing heard", async () => {
    const r = await readVideoFile(URL_OK, { fetchImpl: serve(made["silent.mp4"]), bin });
    if (!r.ok) throw new Error(r.detail);
    expect(r.data.measurements).toMatchObject({ hasAudio: false, cuts: 1 });
    expect("silenceShare" in r.data.measurements).toBe(false);
    expect(r.data.had).toEqual({ footage: true, audio: false });
    expect(r.data.limitations).toContain(READ_NOTES.noSound);
    // Nothing was left unmeasured that this file has, so the reading is whole.
    expect(r.data.status).toBe("completed");
  }, 60_000);

  withFfmpeg("what could not be measured in time or in full is left out, said, and makes the reading partial", async () => {
    // The scan of the picture is stopped at once: no cut, no shot length, and the reason.
    const noScan = await readVideoFile(URL_OK, { fetchImpl: serve(made["cut.mp4"]), bin, limits: { scanMs: 1 } });
    if (noScan.ok) {
      expect(noScan.data.status).toBe("partial");
      expect("cuts" in noScan.data.measurements || "avgShotSec" in noScan.data.measurements).toBe(false);
      expect(noScan.data.limitations).toEqual(expect.arrayContaining([READ_NOTES.scanStopped, MEASURE_LIMITS.noPicture]));
    } else expect(noScan.reason).toBe("not_a_video"); // stopped before it had even opened the file
    // Sound longer than can be heard at once: no share of silence, never one for the first seconds only.
    const long = await readVideoFile(URL_OK, { fetchImpl: serve(made["cut.mp4"]), bin, limits: { listenMaxSec: 2 } });
    if (!long.ok) throw new Error(long.detail);
    expect(long.data.status).toBe("partial");
    expect("silenceShare" in long.data.measurements).toBe(false);
    expect(long.data.limitations).toContain(READ_NOTES.soundTooLong(2));
    expect(long.data.measurements.cuts).toBe(1);
    // The listen is stopped at once: the picture's numbers are kept, nothing about the sound is.
    const deaf = await readVideoFile(URL_OK, { fetchImpl: serve(made["cut.mp4"]), bin, limits: { listenMs: 1 } });
    if (!deaf.ok) throw new Error(deaf.detail);
    expect([deaf.data.status, deaf.data.had]).toEqual(["partial", { footage: true, audio: false }]);
    expect("silenceShare" in deaf.data.measurements).toBe(false);
    expect(deaf.data.limitations).toContain(READ_NOTES.soundNotRead);
    expect(deaf.data.measurements).toMatchObject({ cuts: 1, hasAudio: true });
  }, 60_000);

  withFfmpeg("a file with no picture, or that is not a video at all, is refused and nothing is left behind", async () => {
    const before = tempFolders();
    for (const body of [made["tone.m4a"], new TextEncoder().encode("TEST this is not a video"), new Uint8Array(2000)]) {
      const r = await readVideoFile(URL_OK, { fetchImpl: serve(body), bin });
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.reason).toBe("not_a_video");
    }
    expect(tempFolders()).toBe(before);
  }, 60_000);

  /** A JPEG's width and height, read from its frame header. */
  const jpegSize = (b: Buffer): [number, number] | null => { for (let i = 2; i + 9 < b.length; ) { if (b[i] !== 0xff) return null; const m = b[i + 1]; const len = b.readUInt16BE(i + 2); if (m >= 0xc0 && m <= 0xc3) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)]; i += 2 + len; } return null; };

  withFfmpeg("takes the stills chosen from a real file's own measurements in the same pass, and the file is gone all the same", async () => {
    const before = tempFolders();
    let chosen: number[] = [];
    let told: { fingerprint: string; cutTimes: unknown } | null = null;
    const r = await readVideoFile(URL_OK, {
      fetchImpl: serve(made["cut.mp4"]), bin,
      stills: ({ measurements, fingerprint }) => { told = { fingerprint, cutTimes: measurements.cutTimes }; chosen = planFrames(measurements).frames.map((f) => f.atSec); return chosen; },
    });
    if (!r.ok) throw new Error(r.detail);
    // The choice was made from this file's own cut and fingerprint, and gave moments on both sides of the cut.
    expect(told).toEqual({ fingerprint: fingerprintBytes(made["cut.mp4"]), cutTimes: [2] });
    expect(chosen.some((t) => t < 2) && chosen.some((t) => t > 2)).toBe(true);
    const stills = r.data.stills!;
    expect(stills.asked).toBe(chosen.length);
    expect(stills.note).toBeUndefined();
    expect(stills.taken.map((t) => t.atSec)).toEqual(chosen);
    const pics = stills.taken.map((t) => ({ atSec: t.atSec, pic: Buffer.from(t.data, "base64") }));
    for (const { pic } of pics) { expect(wholeJpeg(pic)).toBe(true); expect(jpegSize(pic)).toEqual([720, 1280]); expect(pic.byteLength).toBeLessThan(STILL_LIMITS.maxBytes); }
    // Red until the cut and blue after it: every still from one side is the same picture, and the two sides differ.
    const [red, blue] = [pics.filter((x) => x.atSec < 2), pics.filter((x) => x.atSec > 2)];
    for (const x of red) expect(x.pic.equals(red[0].pic)).toBe(true);
    for (const x of blue) expect(x.pic.equals(blue[0].pic)).toBe(true);
    expect(red[0].pic.equals(blue[0].pic)).toBe(false);
    // The reading itself is the one a read without stills gives, and the stills are not part of what is stored.
    const plain = await readVideoFile(URL_OK, { fetchImpl: serve(made["cut.mp4"]), bin });
    if (!plain.ok) throw new Error(plain.detail);
    expect("stills" in plain.data).toBe(false);
    expect({ ...r.data, cost: null, stills: null }).toEqual({ ...plain.data, cost: null, stills: null });
    expect(JSON.stringify(readingInput(r.data, "2026-12-05T10:00:00.000Z"))).not.toContain(stills.taken[0].data.slice(0, 40));
    expect(tempFolders()).toBe(before);
  }, 60_000);

  withFfmpeg("stills are of the picture that was measured, not of another picture in the file", async () => {
    const r = await readVideoFile(URL_OK, { fetchImpl: serve(made["twopics.mp4"]), bin, stills: () => [0.5, 3] });
    if (!r.ok) throw new Error(r.detail);
    // The wide grey picture is the one measured (the file lists it first); the tall red and blue one is not.
    expect([r.data.measurements.width, r.data.measurements.height]).toEqual([320, 180]);
    const pics = r.data.stills!.taken.map((t) => Buffer.from(t.data, "base64"));
    expect(pics).toHaveLength(2);
    for (const p of pics) { const [w, h] = jpegSize(p)!; expect(w).toBe(720); expect(Math.abs(h - 405)).toBeLessThanOrEqual(1); }
    expect(pics[0].equals(pics[1])).toBe(true);
  }, 60_000);

  withFfmpeg("a real dissolve: a change of shot the scene score does not see is found, placed and counted, and no still is planned inside it", async () => {
    const before = tempFolders();
    const r = await readVideoFile(URL_OK, { fetchImpl: serve(made["dissolve.mp4"]), bin });
    if (!r.ok) throw new Error(r.detail);
    const m = r.data.measurements;
    // The picture never changes all at once, so the scan alone would have said: no cut, one shot of 4.5 seconds.
    expect([m.cuts, m.cutTimes?.length, m.blendTimes?.length]).toEqual([1, 1, 1]);
    expect(m.cutTimes).toEqual(m.blendTimes);
    expect(Math.abs(m.blendTimes![0] - 2.25)).toBeLessThanOrEqual(0.07);
    expect(Math.abs(m.blendSec![0] - 0.5)).toBeLessThanOrEqual(0.14);
    expect(Math.abs(m.openingShotSec! - 2.25)).toBeLessThanOrEqual(0.07);
    expect(r.data.limitations).toContain(MEASURE_LIMITS.joinsAndBlends);
    expect(measurements.safeParse(m).success).toBe(true);
    const plan = planFrames(m);
    expect(plan.frames.some((f) => f.atSec > 2 && f.atSec < 2.5)).toBe(false);
    expect(plan.frames.some((f) => f.atSec < 2) && plan.frames.some((f) => f.atSec > 2.5)).toBe(true);
    expect(tempFolders()).toBe(before);
  }, 60_000);

  withFfmpeg("real text laid over a moving picture inside a shot: found where it appears, not counted as a change of shot, and the frame plan looks just after it", async () => {
    const r = await readVideoFile(URL_OK, { fetchImpl: serve(made["caption.mp4"]), bin });
    if (!r.ok) throw new Error(r.detail);
    const m = r.data.measurements;
    expect(m.likelyTextChanges).toHaveLength(1);
    expect(Math.abs(m.likelyTextChanges![0] - 3)).toBeLessThanOrEqual(0.2);
    expect(m.cutTimes!.some((t) => Math.abs(t - 3) < 0.5)).toBe(false);
    // Nothing is said about it where it was done: the notes speak only of what was not.
    expect(r.data.limitations.some((l) => /on-screen text/.test(l))).toBe(false);
    const at = planFrames(m).frames.find((f) => f.why.includes("text_change"))?.atSec;
    expect(at! > 3 && at! < 3.6).toBe(true);
  });

  it("fetches only from an address it may read, and never follows a redirect", async () => {
    let calls = 0;
    const counting = (async () => { calls++; return new Response(new Uint8Array(10)); }) as unknown as typeof fetch;
    for (const url of ["https://example.com/TEST.mp4", "http://scontent.cdninstagram.com/TEST.mp4", "file:///etc/passwd", "https://cdninstagram.com.example.com/TEST.mp4", "not a url", ""]) {
      const r = await readVideoFile(url, { fetchImpl: counting, bin: "/TEST/none" });
      expect(r.ok, url).toBe(false);
      if (!r.ok) expect(r.reason, url).toBe("not_allowed");
    }
    expect(calls).toBe(0);
    let seen: RequestInit | undefined;
    const spy = (async (_u: unknown, init?: RequestInit) => { seen = init; return new Response(null, { status: 404 }); }) as unknown as typeof fetch;
    const r = await readVideoFile(URL_OK, { fetchImpl: spy, bin: "/TEST/none" });
    expect(seen?.redirect).toBe("error");
    expect(!r.ok && r.reason).toBe("fetch_failed");
  });

  it("refuses a file larger than it reads, by its stated size or as it arrives, without holding it", async () => {
    const stated = await readVideoFile(URL_OK, { fetchImpl: serve(new Uint8Array(10), { headers: { "content-length": String(READ_LIMITS.maxBytes + 1) } }), bin: "/TEST/none" });
    expect(!stated.ok && stated.reason).toBe("too_large");
    let sent = 0;
    const endless = (async () => new Response(new ReadableStream<Uint8Array>({ pull(c) { sent += 8_000_000; c.enqueue(new Uint8Array(8_000_000)); } }))) as unknown as typeof fetch;
    const streamed = await readVideoFile(URL_OK, { fetchImpl: endless, bin: "/TEST/none" });
    expect(!streamed.ok && streamed.reason).toBe("too_large");
    // What arrived before it was refused is counted; nothing arrived for the one refused by its stated size.
    if (!streamed.ok) expect(streamed.cost.bytes).toBeGreaterThan(READ_LIMITS.maxBytes);
    if (!stated.ok) expect("bytes" in stated.cost).toBe(false);
    expect(sent).toBeLessThanOrEqual(READ_LIMITS.maxBytes + 16_000_000);
  });

  withFfmpeg("a file whose picture cannot be decoded to the end is refused, with what the try cost: nothing is said about a picture not seen whole", async () => {
    const before = tempFolders();
    for (const name of ["cutoff.mp4", "headeronly.mp4", "blank.mp4"]) {
      const r = await readVideoFile(URL_OK, { fetchImpl: serve(made[name]), bin });
      expect(r.ok, name).toBe(false);
      if (!r.ok) {
        expect(r.reason, name).toBe("undecodable");
        expect(r.cost.bytes, name).toBe(made[name].byteLength);
        expect(r.cost.seconds, name).toBeGreaterThanOrEqual(0);
      }
    }
    // The whole file it was cut from reads to the end.
    const whole = await readVideoFile(URL_OK, { fetchImpl: serve(made["big.mp4"]), bin });
    expect(whole.ok && [whole.data.status, whole.data.measurements.durationSec, whole.data.measurements.hasAudio]).toEqual(["completed", 6, false]);
    expect(tempFolders()).toBe(before);
  }, 60_000);

  withFfmpeg("a sound track that does not cover the video gives no share of silence, and says how much there was", async () => {
    const r = await readVideoFile(URL_OK, { fetchImpl: serve(made["shortsound.mp4"]), bin });
    if (!r.ok) throw new Error(r.detail);
    expect("silenceShare" in r.data.measurements).toBe(false);
    expect(r.data.limitations.some((l) => /^The sound that could be read is 0\.\d+ seconds and the video is 4(\.\d+)?, so no share of silence and no loudness were measured, and speech and music were not judged\.$/.test(l))).toBe(true);
    expect(r.data.limitations).not.toContain(READ_NOTES.soundNotRead);
    // The sound was read: it is short, not unreadable.
    expect([r.data.status, r.data.had, r.data.measurements.cuts]).toEqual(["partial", { footage: true, audio: true }, 1]);
  }, 60_000);

  withFfmpeg("with two pictures in a file, the size, the rate, the cuts and the end are all the first one's", async () => {
    const r = await readVideoFile(URL_OK, { fetchImpl: serve(made["twopics.mp4"]), bin });
    if (!r.ok) throw new Error(r.detail);
    // The first picture is grey from start to end: no cut. The red-to-blue one, though marked default, is not read at all.
    expect(r.data.measurements).toMatchObject({ width: 320, height: 180, aspect: "16:9", fps: 25, cuts: 0, cutTimes: [], openingShotSec: 4, hasAudio: false });
    expect(r.data.status).toBe("completed");
  }, 60_000);

  withFfmpeg("a picture shorter than the file is measured to where it ends, and the reading says so", async () => {
    const r = await readVideoFile(URL_OK, { fetchImpl: serve(made["longsound.mp4"]), bin });
    if (!r.ok) throw new Error(r.detail);
    expect(r.data.measurements.durationSec).toBeGreaterThan(3.9);
    expect(r.data.measurements).toMatchObject({ cuts: 0, cutScanSec: 2, openingShotSec: 2, avgShotSec: 2 });
    expect(r.data.limitations).toContain(MEASURE_LIMITS.partial(2));
    expect(r.data.status).toBe("partial");
  }, 60_000);

  withFfmpeg("a slow frame rate is read like any other: the whole picture, to its real end", async () => {
    const r = await readVideoFile(URL_OK, { fetchImpl: serve(made["slow.mp4"]), bin });
    if (!r.ok) throw new Error(r.detail);
    expect(r.data.measurements).toMatchObject({ durationSec: 6, fps: 5, cutTimes: [3], cuts: 1, openingShotSec: 3, avgShotSec: 3, medianShotSec: 3 });
    expect("cutScanSec" in r.data.measurements).toBe(false);
    expect(r.data.limitations.some((l) => /measured over the first/.test(l))).toBe(false);
    expect(r.data.status).toBe("completed");
  }, 60_000);

  withFfmpeg("only MP4 and MOV are read: a stream format is refused, since cut off part way it would only look shorter", async () => {
    for (const body of [made["stream.ts"], made["stream.ts"].slice(0, Math.floor(made["stream.ts"].byteLength / 2 / 188) * 188)]) {
      const r = await readVideoFile(URL_OK, { fetchImpl: serve(body), bin });
      expect(r.ok).toBe(false);
      if (!r.ok) expect([r.reason, r.cost.bytes]).toEqual(["unsupported", body.byteLength]);
    }
  }, 60_000);

  withFfmpeg("a file written in fragments is not read, whole or cut between two fragments: the two cannot be told apart", async () => {
    for (const name of ["fragments.mp4", "fragments-cut.mp4", "fragments-usual.mp4", "fragments-usual-cut.mp4"]) {
      const r = await readVideoFile(URL_OK, { fetchImpl: serve(made[name]), bin });
      expect(!r.ok && [r.reason, r.cost.bytes], name).toEqual(["unsupported", made[name].byteLength]);
    }
  }, 60_000);

  describe("what the tool reports decides what is said", () => {
    type Exec = NonNullable<NonNullable<Parameters<typeof readVideoFile>[1]>["exec"]>;
    type Step = Partial<{ out: Buffer; err: string; code: number | null; stopped: boolean }>;
    const header = (duration: string) => `Input #0, mov,mp4, from 'TEST':\n  Duration: ${duration}, start: 0.0\n  Stream #0:0: Video: h264, yuv420p, 1080x1920, 30 fps, 30 tbr\n  Stream #0:1: Audio: aac, 44100 Hz, mono\n`;
    const CUTS = "[Parsed_showinfo_1 @ 0x1] n:0 pts:1 pts_time:2.5 duration:1\n[Parsed_showinfo_1 @ 0x1] n:1 pts:2 pts_time:6 duration:1\n";
    const tone = (sec: number) => { const f = new Float32Array(Math.round(sec * READ_LIMITS.rate)); for (let i = 0; i < f.length; i++) f[i] = 0.3 * Math.sin(i / 6); return Buffer.from(f.buffer); };
    const seen: string[][] = [];
    /** A packet list for a picture that ends at `sec` seconds, with its frames stored out of order. */
    const packets = (sec: number) => `#tb 0: 1/1000\n0, -66, 0, 33, 100, 0x1\n0, -33, ${Math.round(sec * 1000) - 33}, 33, 100, 0x2\n0, 0, 33, 33, 100, 0x3\n`;
    /** What the look pass prints for frames taken twice a second up to `sec` seconds, each measuring the same. */
    const frames = (sec: number, v: Partial<Record<"YAVG" | "YLOW" | "YHIGH" | "SATAVG" | "UAVG" | "VAVG", number>> = {}) => {
      const stats = { YAVG: 125.5, YLOW: 60, YHIGH: 191.4, SATAVG: 28, UAVG: 120, VAVG: 142.4, ...v };
      return Buffer.from(Array.from({ length: Math.round(sec * 2) }, (_, i) => `frame:${i}    pts:${i}       pts_time:${i / 2}\n${Object.entries(stats).map(([k, x]) => `lavfi.signalstats.${k}=${x}`).join("\n")}\nlavfi.signalstats.YMIN=16\n`).join(""));
    };
    const SUMMARY = "[Parsed_ebur128_0 @ 0x1] Summary:\n\n  Integrated loudness:\n    I:         -16.3 LUFS\n    Threshold: -26.3 LUFS\n\n  Loudness range:\n    LRA:         4.2 LU\n    Threshold: -36.3 LUFS\n    LRA low:   -19.0 LUFS\n    LRA high:  -14.8 LUFS\n\n  True peak:\n    Peak:       -1.1 dBFS\n";
    /** Small grey frames of one flat picture for `sec` seconds: nothing in them blends into anything. */
    const grey = (sec: number, fps = 30) => Buffer.alloc(Math.ceil(sec * fps) * BLEND.width * BLEND.height, 128);
    /** The size of the frames the pass for text asks for, for the 1080 by 1920 picture the stand-in's header states. */
    const BOX = textFrameSize(1080, 1920)!;
    /** Small grey frames for the pass for text: one flat picture for `sec` seconds, with no text in it. */
    const plain = (sec: number) => Buffer.alloc(Math.ceil(sec * TEXT.fps) * BOX.width * BOX.height, 128);
    /** Whether a run of the tool is the pass for text (./textChanges.ts) rather than the one for dissolves: by the size of its frames. */
    const textPass = (args: string[]) => args.includes("rawvideo") && args.some((a) => a.includes(`scale=${BOX.width}:${BOX.height}`));
    const blendPass = (args: string[]) => args.includes("rawvideo") && !textPass(args);
    /** A tool that answers the opening of the file, the scan, the packet list, the two passes of small grey frames, the look, the listen and the loudness as told. */
    const tool = (o: { duration?: string; open?: Step; scan?: Step; extent?: Step; look?: Step; listen?: Step; loud?: Step; blend?: Step; text?: Step }): Exec => async (_bin, args) => {
      seen.push(args);
      const step = (s: Step | undefined, d: Step) => ({ out: Buffer.alloc(0), err: "", code: 0, stopped: false, ...d, ...(s ?? {}) });
      if (textPass(args)) return step(o.text, { out: plain(10) });
      if (args.includes("rawvideo")) return step(o.blend, { out: grey(10) });
      if (args.includes("f32le")) return step(o.listen, { out: tone(10) });
      if (args.includes("framecrc")) return step(o.extent, { out: Buffer.from(packets(10)) });
      if (args.includes("-af")) return step(o.loud, { err: SUMMARY });
      if (args.some((a) => a.includes("signalstats"))) return step(o.look, { out: frames(10) });
      if (args.includes("-vf")) return step(o.scan, { err: header(o.duration ?? "00:00:10.00") + CUTS });
      // Opening a file with no output to write always ends with a failure code; the header is what counts.
      return step(o.open, { err: header(o.duration ?? "00:00:10.00"), code: 1 });
    };
    /** 5,000 bytes laid out as a whole MP4 (./mp4Fixture.ts). Nothing in it is read as media here. */
    const mp4 = wholeMp4(5000);
    const read = (o: Parameters<typeof tool>[0]) => readVideoFile(URL_OK, { fetchImpl: serve(mp4), bin: "/TEST/fake", exec: tool(o), limits: { listenMaxSec: 20 } });

    it("a file whose own layout says it is not all there, or cannot say, is refused before anything is measured", async () => {
      const calls = () => seen.filter((a) => a.includes("-vf") || a.includes("framecrc") || a.includes("f32le")).length;
      const FTYP = box("ftyp", zeros(8));
      const last = wholeMp4DescribedLast(5000);
      for (const [what, body, reason] of [
        ["cut inside the media", mp4.slice(0, 3000), "undecodable"],
        ["cut inside a box's header", mp4.slice(0, 20), "undecodable"],
        ["cut exactly after the description: no media at all", mp4.slice(0, mp4.length - (5000 - FTYP.byteLength - moov([[0, 0]]).byteLength)), "undecodable"],
        ["cut exactly before the description", last.slice(0, last.length - moov([[0, 0]]).byteLength), "undecodable"],
        ["the description points at media that is not there", glue(FTYP, moov([[200], [9000]]), box("mdat", zeros(1000))), "undecodable"],
        ["bytes after the last box", glue(mp4, zeros(16)), "undecodable"],
        ["written in fragments", glue(FTYP, moov([[200]]), box("moof", zeros(40)), box("mdat", zeros(1000))), "unsupported"],
        ["written in fragments, cut before the first one", glue(FTYP, moov([[200]], box("mvex", zeros(24))), box("mdat", zeros(1000))), "unsupported"],
        ["media that runs to the end of the file", glue(FTYP, moov([[200]]), openBox("mdat", zeros(1000))), "unsupported"],
        ["not boxes at all", zeros(5000), "unsupported"],
      ] as const) {
        seen.length = 0;
        const r = await readVideoFile(URL_OK, { fetchImpl: serve(body), bin: "/TEST/fake", exec: tool({}) });
        expect(!r.ok && [r.reason, r.cost.bytes], what).toEqual([reason, body.byteLength]);
        // The tool said the file was fine each time; it was not asked to measure anything.
        expect(calls(), what).toBe(0);
      }
    });

    it("a file with no picture data in it is refused, not returned as a reading with nothing in it", async () => {
      for (const out of [Buffer.alloc(0), Buffer.from("#software: Lavf\n#tb 0: 1/1000\n#media_type 0: video\n")]) {
        const r = await read({ extent: { out } });
        expect(!r.ok && [r.reason, r.detail]).toEqual(["undecodable", "The file holds no picture data, so it was not measured."]);
      }
    });
    const ok = async (o: Parameters<typeof tool>[0]) => { const r = await read(o); if (!r.ok) throw new Error(`${r.reason}: ${r.detail}`); return r.data; };

    it("everything finished and covers the video: a whole reading", async () => {
      seen.length = 0;
      const r = await ok({});
      expect(r.status).toBe("completed");
      expect(r.measurements).toMatchObject({ durationSec: 10, cutTimes: [2.5, 6], cuts: 2, openingShotSec: 2.5, avgShotSec: 3.33, silenceShare: 0, hasAudio: true });
      expect("cutScanSec" in r.measurements).toBe(false);
      expect(new Set(r.limitations).size).toBe(r.limitations.length);
      // The listen is told to stop at the most it may hear, and listens to the first sound stream.
      expect(seen.some((a) => a.includes("f32le") && a[a.indexOf("-t") + 1] === "20" && a[a.indexOf("-map") + 1] === "0:a:0")).toBe(true);
      // The scan, the packet list, the passes for dissolves and for text, and the look are all of the picture the size and rate were read from.
      expect(seen.filter((a) => a.includes("-vf") || a.includes("framecrc")).map((a) => a[a.indexOf("-map") + 1])).toEqual(["0:0", "0:0", "0:0", "0:0", "0:0"]);
      // The loudness is of the same sound stream the listen hears.
      expect(seen.filter((a) => a.includes("-af")).map((a) => a[a.indexOf("-map") + 1])).toEqual(["0:a:0"]);
    });

    it("a file whose picture is not its first stream is still read as one picture: the one the file lists first", async () => {
      const second = header("00:00:10.00").replace("Stream #0:0: Video", "Stream #0:2: Video");
      seen.length = 0;
      const r = await ok({ open: { err: second, code: 1 } });
      expect(r.status).toBe("completed");
      // The scan, the packet list, the passes for dissolves and for text, and the look.
      expect(seen.filter((a) => a.includes("-vf") || a.includes("framecrc")).map((a) => a[a.indexOf("-map") + 1])).toEqual(["0:2", "0:2", "0:2", "0:2", "0:2"]);
    });

    it("a file that will not open in time, or a tool that cannot be run, is said to be that, not 'no picture'", async () => {
      const slow = await read({ open: { stopped: true, code: null } });
      expect(!slow.ok && [slow.reason, slow.detail]).toEqual(["read_failed", "The file could not be opened in time."]);
      const none = await read({ open: { code: null } });
      expect(!none.ok && [none.reason, none.detail]).toEqual(["read_failed", "The tool that reads video files could not be run."]);
      const garbage = await read({ open: { err: "TEST: Invalid data found when processing input\n", code: 1 } });
      expect(!garbage.ok && garbage.reason).toBe("not_a_video");
      const stream = await read({ open: { err: header("00:00:10.00").replace("mov,mp4", "mpegts"), code: 1 } });
      expect(!stream.ok && stream.reason).toBe("unsupported");
    });

    it("a scan that ends in an error is a refusal, whatever its log already holds", async () => {
      for (const code of [1, 69, null]) {
        const r = await read({ scan: { err: CUTS, code } });
        expect(r.ok, String(code)).toBe(false);
        if (!r.ok) expect([r.reason, r.cost.bytes], String(code)).toEqual(["undecodable", 5000]);
      }
    });

    it("a scan stopped for time gives no cut, though its log already holds some", async () => {
      const r = await ok({ scan: { err: CUTS, code: null, stopped: true } });
      expect(r.status).toBe("partial");
      expect("cuts" in r.measurements || "cutTimes" in r.measurements || "avgShotSec" in r.measurements).toBe(false);
      expect(r.limitations).toEqual(expect.arrayContaining([READ_NOTES.scanStopped, MEASURE_LIMITS.noPicture]));
      expect(r.measurements).toMatchObject({ width: 1080, height: 1920, fps: 30, silenceShare: 0 });
    });

    it("a picture that stops well short of the stated length is measured as far as it goes, and says so", async () => {
      const r = await ok({ extent: { out: Buffer.from(packets(4)) } });
      expect(r.status).toBe("partial");
      expect(r.measurements).toMatchObject({ cutTimes: [2.5], cuts: 1, cutScanSec: 4, openingShotSec: 2.5, avgShotSec: 2 });
      expect(r.limitations).toContain(MEASURE_LIMITS.partial(4));
    });

    it("shot lengths end where the picture ends, to the frame, not at the file's stated length", async () => {
      // The picture ends half a second before the file does: still the whole video, and the last shot is not stretched.
      const near = await ok({ extent: { out: Buffer.from(packets(9.5)) } });
      expect(near.status).toBe("completed");
      expect(near.measurements).toMatchObject({ cuts: 2, avgShotSec: 3.17, medianShotSec: 3.5 });
      expect("cutScanSec" in near.measurements).toBe(false);
      // A little more than that, and it is said to stop short.
      const short = await ok({ extent: { out: Buffer.from(packets(9.4)) } });
      expect([short.status, short.measurements.cutScanSec]).toEqual(["partial", 9.4]);
    });

    it("when where the picture ends cannot be read, no cut is given", async () => {
      // The pass failed, was stopped, or listed packets without the time base that places them.
      // The last one failed with nothing listed: that is a pass that did not work, not a file with no picture.
      for (const extent of [{ out: Buffer.from("0, 0, 0, 33, 1, 0x1\n") }, { code: 1 }, { stopped: true, code: null }, { code: 1, out: Buffer.alloc(0) }] as Step[]) {
        const r = await ok({ extent });
        expect(r.status, JSON.stringify(extent)).toBe("partial");
        expect("cuts" in r.measurements || "avgShotSec" in r.measurements, JSON.stringify(extent)).toBe(false);
        expect(r.limitations, JSON.stringify(extent)).toEqual(expect.arrayContaining([READ_NOTES.extentUnknown, MEASURE_LIMITS.noPicture]));
        // What the file states about itself is still given.
        expect(r.measurements).toMatchObject({ durationSec: 10, width: 1080, height: 1920, fps: 30 });
      }
    });

    it("a file that does not state its length keeps its cuts over the picture it holds and gives no share of silence", async () => {
      const r = await ok({ duration: "N/A" });
      expect(r.status).toBe("partial");
      expect(r.measurements).toMatchObject({ cutTimes: [2.5, 6], cuts: 2, cutScanSec: 10 });
      expect("durationSec" in r.measurements || "silenceShare" in r.measurements).toBe(false);
      expect(r.limitations).toEqual(expect.arrayContaining([READ_NOTES.noLengthForSound, MEASURE_LIMITS.partial(10)]));
    });

    it("sound that does not cover the video, that failed, or that was stopped part way gives no share of silence", async () => {
      const short = await ok({ listen: { out: tone(3) } });
      expect([short.status, short.had.audio, "silenceShare" in short.measurements]).toEqual(["partial", true, false]);
      expect(short.limitations).toContain(READ_NOTES.soundShort(3, 10));
      // Stopped with most of the sound already out, and ended in an error with all of it out: neither is trusted.
      for (const listen of [{ out: tone(9.9), stopped: true, code: null }, { out: tone(10), code: 1 }] as Step[]) {
        const r = await ok({ listen });
        expect([r.status, r.had.audio, "silenceShare" in r.measurements], JSON.stringify({ ...listen, out: undefined })).toEqual(["partial", false, false]);
        expect(r.limitations).toContain(READ_NOTES.soundNotRead);
        expect(r.measurements.cuts).toBe(2);
      }
      const long = await ok({ duration: "00:00:30.00", extent: { out: Buffer.from(packets(30)) }, listen: { out: tone(20) } });
      expect(long.limitations).toContain(READ_NOTES.soundTooLong(20));
      expect("silenceShare" in long.measurements).toBe(false);
      // Sound may stop short of the video by half a second and still cover it; a little more and it does not.
      const near = await ok({ listen: { out: tone(9.5) } });
      expect([near.status, near.measurements.silenceShare]).toEqual(["completed", 0]);
      const under = await ok({ listen: { out: tone(9.4) } });
      expect(under.limitations).toContain(READ_NOTES.soundShort(9.4, 10));
      // A video only just longer than can be heard at once is over the limit, not rounded under it.
      const over = await ok({ duration: "00:00:20.40", extent: { out: Buffer.from(packets(20.4)) }, listen: { out: tone(20) } });
      expect(over.limitations).toContain(READ_NOTES.soundTooLong(20));
    });

    describe("whether speech and music are likely", () => {
      const judged = (m: object) => ["speechLikely", "speechGlideShare", "musicLikely", "musicScore"].filter((k) => k in m);
      /** The stand-in tool with a clock: decoding the sound takes `listenMs` of it, and after that every look at the clock moves it on by `tick`. */
      const clocked = (o: Parameters<typeof tool>[0], listenMs: number, tick = 0) => {
        let clock = 0;
        let after = false;
        const inner = tool(o);
        const exec: Exec = async (b, args, timeout, max) => { if (args.includes("f32le")) { clock += listenMs; after = true; } return inner(b, args, timeout, max); };
        const now = () => { if (after) clock += tick; return clock; };
        return readVideoFile(URL_OK, { fetchImpl: serve(mp4), bin: "/TEST/fake", exec, now, limits: { listenMaxSec: 20 } });
      };
      const data = async (p: Promise<Awaited<ReturnType<typeof readVideoFile>>>) => { const r = await p; if (!r.ok) throw new Error(`${r.reason}: ${r.detail}`); return r.data; };

      it("the sound is decoded at the rate the speech detector was made for", async () => {
        expect(READ_LIMITS.rate).toBe(VOICE_READ_RATE);
        seen.length = 0;
        await ok({});
        const listen = seen.find((a) => a.includes("f32le"))!;
        expect([listen[listen.indexOf("-ar") + 1], listen[listen.indexOf("-ac") + 1]]).toEqual([String(VOICE_READ_RATE), "1"]);
      });

      it("sound read over the whole video: both judged, each with what it was decided from, and the reading says what they are", async () => {
        const r = await ok({});
        expect(judged(r.measurements)).toEqual(["speechLikely", "speechGlideShare", "musicLikely", "musicScore"]);
        expect(r.limitations).toEqual(expect.arrayContaining([MEASURE_LIMITS.speech, MEASURE_LIMITS.music]));
        expect(r.limitations.some((l) => /not judged/.test(l))).toBe(false);
        // Neither is part of whether the reading is whole.
        expect(r.status).toBe("completed");
      });

      it("sound that does not cover the video, that failed, that is longer than is heard at once, or of a video of unknown length: nothing judged, and the note says so", async () => {
        for (const [what, o, note] of [
          ["stops short", { listen: { out: tone(3) } }, READ_NOTES.soundShort(3, 10)],
          ["runs past", { listen: { out: tone(15) } }, READ_NOTES.soundPast(15, 10)],
          ["too long", { duration: "00:00:30.00", extent: { out: Buffer.from(packets(30)) }, listen: { out: tone(20) } }, READ_NOTES.soundTooLong(20)],
          ["no length", { duration: "N/A" }, READ_NOTES.noLengthForSound],
          ["failed", { listen: { out: tone(10), code: 1 } }, READ_NOTES.soundNotRead],
        ] as [string, Parameters<typeof tool>[0], string][]) {
          const r = await ok(o);
          expect([what, judged(r.measurements)], what).toEqual([what, []]);
          expect(r.limitations, what).toContain(note);
          expect(r.limitations.includes(MEASURE_LIMITS.speech) || r.limitations.includes(MEASURE_LIMITS.music), what).toBe(false);
        }
        for (const n of [READ_NOTES.soundShort(300, 300), READ_NOTES.soundPast(300, 300), READ_NOTES.soundTooLong(300), READ_NOTES.noLengthForSound]) expect(n).toMatch(/speech and music were not judged\.$/);
      });

      it("the speech detector runs in what is left of the listen's time: not begun with too little left, and the music judgement stands", async () => {
        const late = await data(clocked({}, READ_LIMITS.listenMs - VOICE_PASS.minMs + 1));
        expect(["speechLikely" in late.measurements, late.measurements.musicLikely != null]).toEqual([false, true]);
        expect(late.limitations).toContain(READ_NOTES.voiceNoTime);
        expect(late.limitations).not.toContain(MEASURE_LIMITS.speech);
        expect(late.status).toBe("completed");
        // Just enough: it runs.
        const just = await data(clocked({}, READ_LIMITS.listenMs - VOICE_PASS.minMs));
        expect([typeof just.measurements.speechLikely, just.limitations.includes(READ_NOTES.voiceNoTime)]).toEqual(["boolean", false]);
        // A caller with a tighter listen has that much less for it too.
        const tight = await readVideoFile(URL_OK, { fetchImpl: serve(mp4), bin: "/TEST/fake", exec: tool({}), now: () => 0, limits: { listenMaxSec: 20, listenMs: VOICE_PASS.minMs - 1 } });
        expect(tight.ok && tight.data.limitations.includes(READ_NOTES.voiceNoTime)).toBe(true);
      });

      it("sound under a second is not given to the speech detector: nothing about speech is kept, and it says the sound was too short", async () => {
        // Under about half a second the detector answers "no voice" without examining anything; that is not kept as a judgement.
        const short = await data(read({ duration: "00:00:00.80", listen: { out: tone(0.8) } }));
        expect(["speechLikely" in short.measurements, "speechGlideShare" in short.measurements]).toEqual([false, false]);
        expect(short.limitations).toContain(READ_NOTES.voiceTooShort);
        expect(short.limitations).not.toContain(MEASURE_LIMITS.speech);
        expect([short.limitations.includes(READ_NOTES.voiceNoTime), short.limitations.includes(READ_NOTES.voiceStopped)]).toEqual([false, false]);
        // A second of sound is given to it.
        const enough = await data(read({ duration: "00:00:01.00", listen: { out: tone(1) } }));
        expect([typeof enough.measurements.speechLikely, enough.limitations.includes(READ_NOTES.voiceTooShort)]).toEqual(["boolean", false]);
        expect(VOICE_PASS.minSoundSec).toBe(1);
      });

      it("the note a reading carries about speech gives no figure of how often the detector is right", () => {
        // Its record (57 clips) is of its other use, on at most the first 45 seconds of a clip; a customer can be shown this note.
        expect(MEASURE_LIMITS.speech).not.toMatch(/\d/);
        expect(MEASURE_LIMITS.speech).toMatch(/not a measurement/);
        expect(MEASURE_LIMITS.speech).toMatch(/is not known/);
        // Nor which way it errs: that too is from the record of its other use.
        expect(MEASURE_LIMITS.speech).not.toMatch(/errs|toward/);
        expect(MEASURE_LIMITS.music).toMatch(/No accuracy is known/);
        for (const n of [MEASURE_LIMITS.speech, MEASURE_LIMITS.music, READ_NOTES.voiceTooShort]) { expect(n.length).toBeLessThanOrEqual(300); expect(n).not.toMatch(/[\u2013\u2014]/); }
      });

      it("stopped when the listen's time is used up: nothing about speech is kept, and it says so", async () => {
        // Each look at the clock after the decode moves it on by two thirds of the listen's time: begun with a third
        // left, then stopped at its first check.
        const r = await data(clocked({}, 0, Math.ceil((READ_LIMITS.listenMs * 2) / 3)));
        expect(["speechLikely" in r.measurements, "speechGlideShare" in r.measurements, r.measurements.musicLikely != null]).toEqual([false, false, true]);
        expect(r.limitations).toContain(READ_NOTES.voiceStopped);
        expect(r.limitations).not.toContain(READ_NOTES.voiceNoTime);
      });

      it("a clock that steps back or is not a number during the listen leaves no time for the speech detector, and never fails the read", async () => {
        for (const jump of [-3_600_000, Number.NaN, Number.POSITIVE_INFINITY]) {
          const r = await data(clocked({}, jump));
          expect([String(jump), "speechLikely" in r.measurements, r.limitations.includes(READ_NOTES.voiceNoTime)]).toEqual([String(jump), false, true]);
        }
      });

      it("the listen, the speech detector included, takes no longer than it could before, and its notes fit what a row keeps", () => {
        expect(READ_MAX_MS).toBe(READ_LIMITS.fetchMs + READ_LIMITS.extentMs * 2 + READ_LIMITS.scanMs + READ_LIMITS.lookMs + READ_LIMITS.listenMs + READ_LIMITS.loudMs);
        for (const n of [READ_NOTES.voiceNoTime, READ_NOTES.voiceStopped, READ_NOTES.soundPast(300, 300), MEASURE_LIMITS.speech, MEASURE_LIMITS.music]) expect(n.length).toBeLessThanOrEqual(300);
      });
    });

    describe("the picture's look and the sound's loudness", () => {
      const lookKeys = ["brightness", "contrast", "saturation", "warmth", "lookFrames"] as const;
      const loudKeys = ["loudnessLufs", "truePeakDb"] as const;
      const has = (m: object, keys: readonly string[]) => keys.filter((k) => k in m).length;

      it("measured over the whole video, they are given with the frames they are an average of, and the reading says what they are", async () => {
        const r = await ok({});
        // Against the broadcast range every frame is brought into: luma 16 to 235, colour 16 to 240 (saturation 28 of the 158 a colour can reach).
        expect(r.measurements).toMatchObject({ brightness: 0.5, contrast: 0.6, saturation: 0.18, warmth: 0.1, lookFrames: 20, loudnessLufs: -16.3, truePeakDb: -1.1 });
        expect("loudnessRangeLu" in r.measurements).toBe(false);
        expect(r.limitations).toContain(MEASURE_LIMITS.look);
        expect(r.status).toBe("completed");
        // A reading carries the reader's version. The second version added these; the third counts dissolves among the
        // changes of shot; the fourth keeps whether speech and music are likely; the fifth, where text likely changes
        // inside a shot.
        expect([READER_VERSION, readingInput(r, "2026-12-04T10:00:00.000Z").analysisVersion]).toEqual([5, 5]);
        // The look is asked for at two frames a second (a picture shorter than that gap still gives its one frame),
        // small, in the broadcast range and the BT.709 matrix, 8 bits deep; an error in decoding ends the pass.
        const look = seen.filter((a) => a.some((x) => x.includes("signalstats"))).at(-1)!;
        expect(look[look.indexOf("-vf") + 1]).toBe("fps=2:eof_action=pass,scale=160:-2:out_range=tv:out_color_matrix=bt709,format=yuv420p,signalstats,metadata=mode=print:file=-");
        expect(look.includes("-xerror") && look.includes("-an")).toBe(true);
        const loud = seen.filter((a) => a.includes("-af")).at(-1)!;
        expect([loud[loud.indexOf("-af") + 1], loud.includes("-xerror"), loud.includes("-vn")]).toEqual(["ebur128=peak=true:framelog=quiet", true, true]);
      });

      it("the look is not the video's unless the frames reach the end of the picture; it never changes whether the reading is whole", async () => {
        // Frames to 9.5 s of a 10 s picture reach its end (the last frame stands for the half second after it).
        expect((await ok({ look: { out: frames(9.5) } })).measurements.lookFrames).toBe(19);
        for (const [what, look, note] of [
          // The last frame stands for the half second after it, and from there the usual half second is allowed:
          // frames to 9.5 s reach the end of a 10 s picture, frames to 9 s (the last one at 8.5 s) do not.
          ["frames stop a second short", { out: frames(9) }, READ_NOTES.lookShort],
          ["frames stop a second and a half short", { out: frames(8.5) }, READ_NOTES.lookShort],
          ["a clean pass that printed nothing", { out: Buffer.alloc(0) }, READ_NOTES.lookNoFrames],
          ["frames with a value missing", { out: Buffer.from(frames(10).toString().replace(/lavfi\.signalstats\.VAVG=[^\n]*\n/g, "")) }, READ_NOTES.lookNoFrames],
          ["ended in an error with every frame printed", { out: frames(10), code: 1 }, READ_NOTES.lookNotRead],
          ["stopped for time or size with every frame printed", { out: frames(10), code: null, stopped: true }, READ_NOTES.lookStopped],
        ] as [string, Step, string][]) {
          const r = await ok({ look });
          expect([what, has(r.measurements, lookKeys), r.limitations.includes(note), r.limitations.includes(MEASURE_LIMITS.look)]).toEqual([what, 0, true, false]);
          // The cuts, the silence and the loudness stand, and the reading is still whole.
          expect([what, r.status, r.measurements.cuts, r.measurements.loudnessLufs]).toEqual([what, "completed", 2, -16.3]);
        }
        // Where the picture ends could not be read: the file's stated length is what the frames must reach.
        expect(has((await ok({ extent: { code: 1 }, look: { out: frames(10) } })).measurements, lookKeys)).toBe(5);
        const short = await ok({ extent: { code: 1 }, look: { out: frames(6) } });
        expect([has(short.measurements, lookKeys), short.limitations.includes(READ_NOTES.lookShort)]).toEqual([0, true]);
      });

      it("a picture that covers only part of the video has no look of the video's, however well its own frames were measured", async () => {
        // Four seconds of picture in a file of ten: the frames reach the picture's end, and the look is still not the video's.
        seen.length = 0;
        const part = await ok({ extent: { out: Buffer.from(packets(4)) }, look: { out: frames(4) } });
        expect([has(part.measurements, lookKeys), part.limitations.includes(MEASURE_LIMITS.look)]).toEqual([0, false]);
        expect(part.limitations).toContain("The picture runs for 4 of the video's 10 seconds, so its brightness and colour were not measured as the video's.");
        // It is not even asked for: nothing that pass could print would make it the video's.
        expect(seen.some((a) => a.some((x) => x.includes("signalstats")))).toBe(false);
        // The same reading says the same of its cuts.
        expect([part.status, part.measurements.cutScanSec]).toEqual(["partial", 4]);
        // A picture that stops short by no more than an ordinary file's does is the whole video's picture.
        const near = await ok({ extent: { out: Buffer.from(packets(9.5)) }, look: { out: frames(9.5) } });
        expect(has(near.measurements, lookKeys)).toBe(5);
        const under = await ok({ extent: { out: Buffer.from(packets(9.4)) }, look: { out: frames(9.4) } });
        expect([has(under.measurements, lookKeys), under.limitations.includes(READ_NOTES.lookPartPicture(9.4, 10))]).toEqual([0, true]);
      });

      it("the frames have to reach the picture's end, not the file's: a picture that ends half a second early is measured to where it ends", async () => {
        // The picture ends at 9.5 s of a file that states 10. Frames to 9 s reach that end (the last frame stands for
        // the half second after it, and the usual half second is allowed from there); against the file's 10 s they would not.
        const r = await ok({ extent: { out: Buffer.from(packets(9.5)) }, look: { out: frames(9) } });
        expect([has(r.measurements, lookKeys), r.measurements.lookFrames, r.limitations.includes(READ_NOTES.lookShort)]).toEqual([5, 18, false]);
        // The same frames against a picture that runs the whole 10 s do not reach its end.
        const whole = await ok({ look: { out: frames(9) } });
        expect([has(whole.measurements, lookKeys), whole.limitations.includes(READ_NOTES.lookShort)]).toEqual([0, true]);
      });

      it("a picture or a sound that runs well past the length the video states is not measured as that video's", async () => {
        // Thirty seconds of picture in a file that states ten: an average over the thirty is not the look of the ten.
        seen.length = 0;
        const past = await ok({ extent: { out: Buffer.from(packets(30)) }, look: { out: frames(30) } });
        expect([has(past.measurements, lookKeys), past.limitations.includes(MEASURE_LIMITS.look)]).toEqual([0, false]);
        expect(past.limitations).toContain("The picture runs for 30 seconds and the video states a length of 10, so its brightness and colour were not measured as the video's.");
        expect(seen.some((a) => a.some((x) => x.includes("signalstats")))).toBe(false);
        // By no more than an ordinary file's picture and stated length differ, it is the video's picture.
        const near = await ok({ extent: { out: Buffer.from(packets(10.5)) }, look: { out: frames(10.5) } });
        expect([has(near.measurements, lookKeys), near.limitations.includes(READ_NOTES.lookPastLength(10.5, 10))]).toEqual([5, false]);
        const over = await ok({ extent: { out: Buffer.from(packets(10.6)) }, look: { out: frames(10.6) } });
        expect([has(over.measurements, lookKeys), over.limitations.includes(READ_NOTES.lookPastLength(10.6, 10))]).toEqual([0, true]);
        // Sound: fifteen seconds read for a video that states ten gives no share of silence and no loudness, and says so.
        seen.length = 0;
        const loud = await ok({ listen: { out: tone(15) } });
        expect(["silenceShare" in loud.measurements, has(loud.measurements, loudKeys), loud.status]).toEqual([false, 0, "partial"]);
        expect(loud.limitations).toContain("The sound runs past the length the video states (15 seconds were read and the video states 10), so no share of silence and no loudness were measured, and speech and music were not judged.");
        expect(seen.some((a) => a.includes("-af"))).toBe(false);
        const soundNear = await ok({ listen: { out: tone(10.5) } });
        expect([soundNear.measurements.silenceShare, has(soundNear.measurements, loudKeys)]).toEqual([0, 2]);
      });

      it("whenever the sound gives no share of silence because it does not cover the video, the reading says the loudness went with it", async () => {
        const cases: [string, Parameters<typeof tool>[0], string][] = [
          ["sound stops short", { listen: { out: tone(3) } }, READ_NOTES.soundShort(3, 10)],
          ["longer than can be heard at once", { duration: "00:00:30.00", extent: { out: Buffer.from(packets(30)) }, listen: { out: tone(20) } }, READ_NOTES.soundTooLong(20)],
          ["no stated length", { duration: "N/A" }, READ_NOTES.noLengthForSound],
        ];
        for (const [what, o, note] of cases) {
          seen.length = 0;
          const r = await ok(o);
          expect([what, "silenceShare" in r.measurements, has(r.measurements, loudKeys), r.limitations.includes(note)]).toEqual([what, false, 0, true]);
          // The one note names everything that was not measured or judged, and the loudness pass was not run.
          expect(note, what).toMatch(/so no share of silence and no loudness were measured, and speech and music were not judged\.$/);
          expect(seen.some((a) => a.includes("-af")), what).toBe(false);
          // No other note says the loudness "could not be measured" as if it had been tried.
          expect(r.limitations.includes(READ_NOTES.loudNotRead), what).toBe(false);
        }
      });

      it("a video that does not state its length has no look: nothing says a measurement of its picture covers it", async () => {
        // The length is not stated, whether or not where the picture ends could be read.
        for (const o of [{ duration: "N/A" }, { duration: "N/A", extent: { code: 1 } }] as Parameters<typeof tool>[0][]) {
          seen.length = 0;
          const r = await ok({ ...o, look: { out: frames(10) } });
          expect([has(r.measurements, lookKeys), r.limitations.includes(READ_NOTES.lookNoLength), seen.some((a) => a.some((x) => x.includes("signalstats")))], JSON.stringify(o)).toEqual([0, true, false]);
          // It is not said to stop short of an end nobody knows.
          expect(r.limitations).not.toContain(READ_NOTES.lookShort);
        }
        expect(READ_NOTES.lookNoLength).toBe("The video's length is not known, so nothing says a measurement of its picture covers it, and its brightness and colour were not measured.");
      });

      it("an HDR picture is not measured for its look, and a scan that ran out of time is not followed by another pass over the picture", async () => {
        for (const said of ["yuv420p10le(tv, bt2020nc/bt2020/smpte2084),", "yuv420p10le(tv, bt2020nc/bt2020/arib-std-b67),"]) {
          seen.length = 0;
          const r = await ok({ open: { err: header("00:00:10.00").replace("yuv420p,", said), code: 1 } });
          expect([has(r.measurements, lookKeys), r.limitations.includes(READ_NOTES.lookHdr), seen.some((a) => a.some((x) => x.includes("signalstats")))], said).toEqual([0, true, false]);
          expect(r.measurements.cuts).toBe(2);
        }
        seen.length = 0;
        const slow = await ok({ scan: { err: CUTS, code: null, stopped: true } });
        // It was not tried, and the reading says that, not that it was tried and ran out of time. A scan is stopped
        // for taking too long or for printing too much, and the sentences say "stopped", not "in time".
        expect([READ_NOTES.scanStopped, READ_NOTES.lookNotTried].some((n) => /in time/.test(n))).toBe(false);
        expect([has(slow.measurements, lookKeys), slow.limitations.includes(READ_NOTES.lookNotTried), slow.limitations.includes(READ_NOTES.lookStopped), seen.some((a) => a.some((x) => x.includes("signalstats")))]).toEqual([0, true, false, false]);
      });

      it("loudness is given only for sound that covers the video and was loud enough to measure", async () => {
        // The same conditions as the share of silence: sound that is short, failed, too long or of unknown length gives none, and is not even asked.
        for (const o of [{ listen: { out: tone(3) } }, { listen: { out: tone(10), code: 1 } }, { duration: "00:00:30.00", extent: { out: Buffer.from(packets(30)) }, listen: { out: tone(20) } }, { duration: "N/A" }] as Parameters<typeof tool>[0][]) {
          seen.length = 0;
          const r = await ok(o);
          expect([has(r.measurements, loudKeys), seen.some((a) => a.includes("-af"))], JSON.stringify({ ...o, listen: undefined })).toEqual([0, false]);
        }
        for (const [what, loud, note] of [
          ["ended in an error with a summary printed", { err: SUMMARY, code: 1 }, READ_NOTES.loudNotRead],
          ["stopped for time", { err: SUMMARY, code: null, stopped: true }, READ_NOTES.loudNotRead],
          // A clean pass with no summary told nothing: that is not evidence of quiet.
          ["no summary", { err: "TEST nothing here\n" }, READ_NOTES.loudNotRead],
          ["at the tool's floor", { err: SUMMARY.replace("-16.3 LUFS", "-70.0 LUFS") }, READ_NOTES.noLoudness],
        ] as [string, Step, string][]) {
          const r = await ok({ loud });
          expect([what, has(r.measurements, loudKeys), r.limitations.includes(note)]).toEqual([what, 0, true]);
          expect([what, r.status, r.measurements.silenceShare, r.measurements.brightness]).toEqual([what, "completed", 0, 0.5]);
        }
        // A peak of nothing keeps the loudness and leaves the peak out.
        const bare = await ok({ loud: { err: SUMMARY.replace("-1.1 dBFS", "-inf dBFS") } });
        expect([bare.measurements.loudnessLufs, "truePeakDb" in bare.measurements]).toEqual([-16.3, false]);
      });

      it("a file with no sound track is asked nothing about its sound", async () => {
        seen.length = 0;
        const silent = header("00:00:10.00").split("\n").filter((l) => !/Audio:/.test(l)).join("\n");
        const r = await ok({ open: { err: silent, code: 1 } });
        expect([has(r.measurements, loudKeys), seen.some((a) => a.includes("-af") || a.includes("f32le")), r.limitations.includes(READ_NOTES.noSound), r.measurements.brightness]).toEqual([0, false, true, 0.5]);
      });
    });
    describe("the pass that looks for dissolves", () => {
      const SIZE = BLEND.width * BLEND.height;
      /** Ten seconds of small grey frames: one made-up picture, mixed into another over half a second from 4 s. */
      const dissolving = () => {
        const [a, b] = [Buffer.alloc(SIZE), Buffer.alloc(SIZE)];
        for (let i = 0; i < SIZE; i++) { a[i] = (Math.floor(i / 8) * 37) % 200 + 20; b[i] = (Math.floor(i / 5) * 91) % 200 + 20; }
        const frames: Buffer[] = [];
        for (let f = 0; f < 300; f++) { const share = Math.min(1, Math.max(0, (f - 119) / 16)); frames.push(Buffer.from(a.map((v, i) => Math.round(v * (1 - share) + b[i] * share)))); }
        return Buffer.concat(frames);
      };
      /** The stand-in tool with a clock: the scan takes `scanMs` of it. */
      const timed = (o: Parameters<typeof tool>[0], scanMs = 5_000) => {
        let clock = 0;
        const runs: { args: string[]; timeout: number; max: number }[] = [];
        const inner = tool(o);
        const exec: Exec = async (b, args, timeout, max) => {
          runs.push({ args, timeout, max });
          if (args.some((x) => x.includes("showinfo"))) clock += scanMs;
          return inner(b, args, timeout, max);
        };
        const blendRuns = () => runs.filter((r) => blendPass(r.args));
        return { blendRuns, read: (limits: NonNullable<Parameters<typeof readVideoFile>[1]>["limits"] = {}) => readVideoFile(URL_OK, { fetchImpl: serve(mp4), bin: "/TEST/fake", exec, now: () => clock, limits: { listenMaxSec: 20, ...limits } }) };
      };
      const data = async (r: ReturnType<ReturnType<typeof timed>["read"]>) => { const x = await r; if (!x.ok) throw new Error(`${x.reason}: ${x.detail}`); return x.data; };

      it("is of the picture that was scanned, small and grey, at the picture's own rate, in what is left of the scan's time", async () => {
        const q = timed({});
        const r = await data(q.read());
        const [run] = q.blendRuns();
        expect(q.blendRuns()).toHaveLength(1);
        expect(run.args[run.args.indexOf("-map") + 1]).toBe("0:0");
        expect(run.args[run.args.indexOf("-vf") + 1]).toBe(`fps=30,scale=${BLEND.width}:${BLEND.height},format=gray`);
        expect(run.args).toEqual(expect.arrayContaining(["-xerror", "-an", "rawvideo", "pipe:1"]));
        expect(run.timeout).toBe(READ_LIMITS.scanMs - 5_000);
        // Room for the longest video it looks through and no more.
        expect([run.max > BLEND.maxSec * 30 * SIZE, run.max < (BLEND.maxSec + 5) * 30 * SIZE + 2_000_000]).toEqual([true, true]);
        // One flat picture: looked for, none found. The cuts are the scan's.
        expect([r.measurements.cutTimes, r.measurements.blendTimes, r.measurements.blendSec]).toEqual([[2.5, 6], [], []]);
        expect(r.limitations).toContain(MEASURE_LIMITS.joinsAndBlends);
        expect(r.status).toBe("completed");
      });

      it("a dissolve it finds is a change of shot among the cuts, and the shot lengths count it", async () => {
        const r = await data(timed({ blend: { out: dissolving() } }).read());
        const m = r.measurements;
        expect([m.cuts, m.cutTimes?.length, m.blendTimes?.length]).toEqual([3, 3, 1]);
        expect(Math.abs(m.blendTimes![0] - 4.23)).toBeLessThanOrEqual(0.07);
        expect(m.cutTimes).toEqual([2.5, m.blendTimes![0], 6]);
        expect(Math.abs(m.blendSec![0] - 0.5)).toBeLessThanOrEqual(0.14);
        expect(m.avgShotSec).toBe(2.5);
        expect(measurements.safeParse(m).success).toBe(true);
      });

      it("that did not finish, failed, gave nothing or stopped short of the picture's end: the cuts are kept and it says dissolves were not found", async () => {
        const short = Buffer.alloc(8 * 30 * SIZE, 128);
        for (const [name, blend] of [["stopped", { stopped: true, code: null }], ["failed", { code: 1 }], ["nothing", { out: Buffer.alloc(0) }], ["short", { out: short }], ["not a whole frame", { out: Buffer.alloc(SIZE - 1, 128) }]] as [string, Step][]) {
          const r = await data(timed({ blend }).read());
          expect([name, r.measurements.cutTimes, "blendTimes" in r.measurements, r.status], name).toEqual([name, [2.5, 6], false, "completed"]);
          expect(r.limitations, name).toEqual(expect.arrayContaining([READ_NOTES.blendsNotRead, MEASURE_LIMITS.joins]));
          expect(r.limitations, name).not.toContain(MEASURE_LIMITS.joinsAndBlends);
        }
      });

      it("is not begun for a video longer than it looks through, or when the scan left too little time, and says which", async () => {
        const long = timed({ duration: "00:03:20.00", extent: { out: Buffer.from(packets(200)) }, look: { out: frames(200) }, listen: { out: tone(20) } });
        const r = await data(long.read());
        expect([long.blendRuns().length, "blendTimes" in r.measurements]).toEqual([0, false]);
        expect(r.limitations).toEqual(expect.arrayContaining([READ_NOTES.blendsTooLong(BLEND.maxSec), MEASURE_LIMITS.joins]));
        const slow = timed({}, READ_LIMITS.scanMs - BLEND_PASS.minMs + 1);
        const s = await data(slow.read());
        expect([slow.blendRuns().length, "blendTimes" in s.measurements, s.measurements.cutTimes]).toEqual([0, false, [2.5, 6]]);
        expect(s.limitations).toEqual(expect.arrayContaining([READ_NOTES.blendsNoTime, MEASURE_LIMITS.joins]));
        // Just enough: it runs, with exactly what is left.
        const just = timed({}, READ_LIMITS.scanMs - BLEND_PASS.minMs);
        await data(just.read());
        expect(just.blendRuns().map((x) => x.timeout)).toEqual([BLEND_PASS.minMs]);
        // A caller with a tighter limit on the scan has that much less for this pass too.
        const tight = timed({}, 5_000);
        await data(tight.read({ scanMs: 20_000 }));
        expect(tight.blendRuns().map((x) => x.timeout)).toEqual([15_000]);
      });

      it("a clock that steps back during the scan, or is not a number, never gives the pass more than the scan's own time, and never fails the read", async () => {
        for (const jump of [-3_600_000, Number.NaN, Number.NEGATIVE_INFINITY, Number.POSITIVE_INFINITY]) {
          let clock = 0;
          const runs: number[] = [];
          const inner = tool({});
          const exec: Exec = async (b, args, timeout, max) => {
            if (blendPass(args)) runs.push(timeout);
            if (args.some((x) => x.includes("showinfo"))) clock += jump;
            return inner(b, args, timeout, max);
          };
          const r = await readVideoFile(URL_OK, { fetchImpl: serve(mp4), bin: "/TEST/fake", exec, now: () => clock, limits: { listenMaxSec: 20 } });
          expect([String(jump), r.ok, r.ok && r.data.measurements.cutTimes], String(jump)).toEqual([String(jump), true, [2.5, 6]]);
          // Not begun, and said so: the scan is taken to have used its time.
          expect(runs, String(jump)).toEqual([]);
          if (r.ok) expect(r.data.limitations, String(jump)).toContain(READ_NOTES.blendsNoTime);
        }
      });

      it("with no clock handed in, the pass is given a whole number of milliseconds, never more than the scan's time (a time limit that is not a whole number is refused by the system)", async () => {
        const limits: number[] = [];
        const inner = tool({});
        const exec: Exec = async (b, args, timeout, max) => { if (blendPass(args)) limits.push(timeout); return inner(b, args, timeout, max); };
        const r = await readVideoFile(URL_OK, { fetchImpl: serve(mp4), bin: "/TEST/fake", exec, limits: { listenMaxSec: 20 } });
        expect(r.ok).toBe(true);
        expect(limits).toHaveLength(1);
        expect([Number.isInteger(limits[0]), limits[0] > 0 && limits[0] <= READ_LIMITS.scanMs]).toEqual([true, true]);
      });

      it("a scan that was stopped, or a picture whose end could not be read, is not looked through at all", async () => {
        for (const o of [{ scan: { stopped: true, code: null } as Step }, { extent: { code: 1 } as Step }]) {
          const q = timed(o);
          await q.read();
          expect(q.blendRuns()).toEqual([]);
        }
      });

      it("a read takes no longer than it could before: every note it can add fits what a row keeps", () => {
        expect(READ_MAX_MS).toBe(READ_LIMITS.fetchMs + READ_LIMITS.extentMs * 2 + READ_LIMITS.scanMs + READ_LIMITS.lookMs + READ_LIMITS.listenMs + READ_LIMITS.loudMs);
        for (const note of [READ_NOTES.blendsTooLong(BLEND.maxSec), READ_NOTES.blendsNoTime, READ_NOTES.blendsNotRead]) expect(note.length).toBeLessThanOrEqual(300);
      });
    });

    describe("the pass that looks for text that changes inside a shot", () => {
      const SIZE = BOX.width * BOX.height;
      /**
       * Ten seconds of small grey frames for the pass for text: one plain picture, with a line of made-up strokes (light
       * and dark columns, as caption letters with their dark edge are at this size) laid over it from `from` seconds.
       */
      const captioned = (from: number) => {
        const frames: Buffer[] = [];
        for (let f = 0; f < 10 * TEXT.fps; f++) {
          const b = Buffer.alloc(SIZE, 128);
          if (f >= from * TEXT.fps) for (let y = 220; y < 230; y++) for (let x = 40; x < 140; x++) b[y * BOX.width + x] = (x + Math.floor(y / 3)) % 3 === 0 ? 235 : 16;
          frames.push(b);
        }
        return Buffer.concat(frames);
      };
      /**
       * The stand-in tool with a clock: the scan takes `scanMs` of it and the pass for dissolves `blendMs`, and the
       * search for text is told the time is up when `late`.
       */
      const timed = (o: Parameters<typeof tool>[0], scanMs = 5_000, late = false, blendMs = 0) => {
        let clock = 0;
        const runs: { args: string[]; timeout: number; max: number }[] = [];
        const inner = tool(o);
        const exec: Exec = async (b, args, timeout, max) => {
          runs.push({ args, timeout, max });
          if (args.some((x) => x.includes("showinfo"))) clock += scanMs;
          if (blendPass(args)) clock += blendMs;
          if (late && textPass(args)) clock += READ_LIMITS.scanMs;
          return inner(b, args, timeout, max);
        };
        const textRuns = () => runs.filter((r) => textPass(r.args));
        return { textRuns, runs, read: (limits: NonNullable<Parameters<typeof readVideoFile>[1]>["limits"] = {}) => readVideoFile(URL_OK, { fetchImpl: serve(mp4), bin: "/TEST/fake", exec, now: () => clock, limits: { listenMaxSec: 20, ...limits } }) };
      };
      const data = async (r: ReturnType<ReturnType<typeof timed>["read"]>) => { const x = await r; if (!x.ok) throw new Error(`${x.reason}: ${x.detail}`); return x.data; };

      it("is of the picture that was scanned, after the dissolves, small and grey in the picture's own shape, in what is left of the scan's time", async () => {
        const q = timed({});
        const r = await data(q.read());
        expect(q.textRuns()).toHaveLength(1);
        const [run] = q.textRuns();
        expect(run.args[run.args.indexOf("-map") + 1]).toBe("0:0");
        expect(run.args[run.args.indexOf("-vf") + 1]).toBe(`fps=${TEXT.fps},scale=180:320,format=gray`);
        expect(run.args).toEqual(expect.arrayContaining(["-xerror", "-an", "rawvideo", "pipe:1"]));
        // After the pass for dissolves, with what is left of the scan's time, and room for the longest video it looks through.
        expect(q.runs.findIndex((x) => textPass(x.args))).toBeGreaterThan(q.runs.findIndex((x) => blendPass(x.args)));
        expect(run.timeout).toBe(READ_LIMITS.scanMs - 5_000);
        expect([run.max > TEXT.maxSec * TEXT.fps * SIZE, run.max < (TEXT.maxSec + 5) * TEXT.fps * SIZE + 2_000_000]).toEqual([true, true]);
        // One plain picture: looked for, none found, and nothing said about it.
        expect(r.measurements.likelyTextChanges).toEqual([]);
        expect(r.measurements.cutTimes).toEqual([2.5, 6]);
        expect(r.limitations.some((l) => /on-screen text/.test(l))).toBe(false);
        expect(r.status).toBe("completed");
        expect(measurements.safeParse(r.measurements).success).toBe(true);
      });

      it("a caption that appears inside a shot is kept as a likely change of text, and the frame plan looks just after it", async () => {
        const r = await data(timed({ text: { out: captioned(4) } }).read());
        expect(r.measurements.likelyTextChanges).toEqual([4]);
        // It is not a change of shot: the cuts and the shot lengths are what they were.
        expect([r.measurements.cutTimes, r.measurements.cuts, r.measurements.avgShotSec]).toEqual([[2.5, 6], 2, 3.33]);
        expect(planFrames(r.measurements).frames.find((f) => f.why.includes("text_change"))?.atSec).toBe(4.3);
        expect(measurements.safeParse(r.measurements).success).toBe(true);
      });

      it("a caption that comes with a cut is the cut's: no change of text is kept there", async () => {
        const r = await data(timed({ text: { out: captioned(6) } }).read());
        expect(r.measurements.likelyTextChanges).toEqual([]);
      });

      it("that did not finish, failed, gave nothing or stopped short of the picture's end: nothing about text is kept, and it says so", async () => {
        for (const [name, text] of [["stopped", { stopped: true, code: null }], ["failed", { code: 1 }], ["nothing", { out: Buffer.alloc(0) }], ["short", { out: plain(8) }], ["not a whole frame", { out: Buffer.alloc(SIZE - 1, 128) }]] as [string, Step][]) {
          const r = await data(timed({ text }).read());
          expect([name, r.measurements.cutTimes, r.measurements.blendTimes, "likelyTextChanges" in r.measurements, r.status], name).toEqual([name, [2.5, 6], [], false, "completed"]);
          expect(r.limitations, name).toContain(READ_NOTES.textNotRead);
        }
      });

      it("is not begun where dissolves were not looked for, for a picture of no stated size, or when too little time is left, and says which", async () => {
        for (const o of [{ blend: { code: 1 } as Step }, { duration: "00:03:20.00", extent: { out: Buffer.from(packets(200)) }, look: { out: frames(200) }, listen: { out: tone(20) } }]) {
          const q = timed(o);
          const r = await data(q.read());
          expect([q.textRuns().length, "likelyTextChanges" in r.measurements]).toEqual([0, false]);
          expect(r.limitations).toContain(READ_NOTES.textNotTried);
        }
        const unsized = timed({ open: { err: header("00:00:10.00").replace("1080x1920, ", ""), code: 1 } });
        const u = await data(unsized.read());
        expect([unsized.textRuns().length, u.limitations.includes(READ_NOTES.textNoSize)]).toEqual([0, true]);
        // The scan and the dissolves together leave too little: the dissolves are kept, the text is not looked for.
        const slow = timed({}, 5_000, false, READ_LIMITS.scanMs - 5_000 - TEXT_PASS.minMs + 1);
        const s2 = await data(slow.read());
        expect([slow.textRuns().length, s2.measurements.blendTimes, "likelyTextChanges" in s2.measurements, s2.limitations.includes(READ_NOTES.textNoTime)]).toEqual([0, [], false, true]);
        // Just enough: it runs, with exactly what is left.
        const just = timed({}, 5_000, false, READ_LIMITS.scanMs - 5_000 - TEXT_PASS.minMs);
        await data(just.read());
        expect(just.textRuns().map((x) => x.timeout)).toEqual([TEXT_PASS.minMs]);
        // A caller with a tighter limit on the scan has that much less for this pass too.
        const tight = timed({}, 5_000);
        await data(tight.read({ scanMs: 20_000 }));
        expect(tight.textRuns().map((x) => x.timeout)).toEqual([15_000]);
      });

      it("a video too short to look at a moment with half a second on each side: nothing is kept about text, not even 'none found', and it says so", async () => {
        const q = timed({ duration: "00:00:00.80", extent: { out: Buffer.from(packets(0.8)) }, blend: { out: grey(0.8) }, text: { out: plain(0.8) }, look: { out: frames(0.8) }, listen: { out: tone(0.8) } });
        const r = await data(q.read());
        expect([q.textRuns().length, "likelyTextChanges" in r.measurements, r.limitations.includes(READ_NOTES.textTooShort)]).toEqual([1, false, true]);
      });

      it("a search that runs past the scan's time is stopped: nothing about text is kept, and it says so", async () => {
        const r = await data(timed({ text: { out: captioned(4) } }, 5_000, true).read());
        expect("likelyTextChanges" in r.measurements).toBe(false);
        expect(r.limitations).toContain(READ_NOTES.textStopped);
        expect(r.status).toBe("completed");
      });

      it("a scan that was stopped, or a picture whose end could not be read, is not looked through for text either, and says so", async () => {
        for (const o of [{ scan: { stopped: true, code: null } as Step }, { extent: { code: 1 } as Step }]) {
          const q = timed(o);
          const r = await data(q.read());
          expect([q.textRuns().length, "likelyTextChanges" in r.measurements, r.limitations.includes(READ_NOTES.textNotTried)]).toEqual([0, false, true]);
        }
      });

      it("a read takes no longer than it could before, it looks through every video the dissolves are looked through in, and every note it can add fits what a row keeps", () => {
        expect(READ_MAX_MS).toBe(READ_LIMITS.fetchMs + READ_LIMITS.extentMs * 2 + READ_LIMITS.scanMs + READ_LIMITS.lookMs + READ_LIMITS.listenMs + READ_LIMITS.loudMs);
        expect(TEXT.maxSec).toBeGreaterThanOrEqual(BLEND.maxSec);
        // These are shown to the customer under each video: short and plain.
        for (const note of [READ_NOTES.textNotTried, READ_NOTES.textNoSize, READ_NOTES.textNoTime, READ_NOTES.textNotRead, READ_NOTES.textStopped, READ_NOTES.textTooShort, MEASURE_LIMITS.textNoCuts, MEASURE_LIMITS.manyText]) {
          expect(note.length).toBeLessThanOrEqual(160);
          expect(note).not.toMatch(/—|–/);
        }
      });
    });

    describe("stills, for a caller that asks (Phase 3, part 14)", () => {
      /** A small whole JPEG: it starts and ends as one does. */
      const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8]), Buffer.alloc(300, 7), Buffer.from([0xff, 0xd9])]);
      type Choose = NonNullable<NonNullable<Parameters<typeof readVideoFile>[1]>["stills"]>;
      /**
       * The stand-in tool with a still for every moment asked (unless told otherwise), a record of every run with
       * its time limit, and a clock: `after` is where the clock stands once everything is measured, and each still
       * moves it on by `eachMs`.
       */
      const rig = (o: { tool?: Parameters<typeof tool>[0]; still?: (atSec: number) => Step; after?: number; eachMs?: number } = {}) => {
        const runs: { args: string[]; timeout: number }[] = [];
        let clock = 0;
        const inner = tool(o.tool ?? {});
        const exec: Exec = async (b, args, timeout, max) => {
          runs.push({ args, timeout });
          if (args.includes("image2pipe")) {
            clock += o.eachMs ?? 0;
            return { out: jpeg, err: "", code: 0, stopped: false, ...(o.still?.(Number(args[args.indexOf("-ss") + 1])) ?? {}) };
          }
          const r = await inner(b, args, timeout, max);
          // The loudness is the last thing measured.
          if (args.includes("-af") && o.after != null) clock = o.after;
          return r;
        };
        const stillRuns = () => runs.filter((r) => r.args.includes("image2pipe"));
        return {
          runs, stillRuns,
          /** Moves the clock on, as work that takes time would. */
          pass: (ms: number) => { clock += ms; },
          read: (stills?: Choose, limits: NonNullable<Parameters<typeof readVideoFile>[1]>["limits"] = {}) =>
            readVideoFile(URL_OK, { fetchImpl: serve(mp4), bin: "/TEST/fake", exec, now: () => clock, limits: { listenMaxSec: 20, ...limits }, ...(stills ? { stills } : {}) }),
        };
      };
      const data = async (r: ReturnType<ReturnType<typeof rig>["read"]>) => { const x = await r; if (!x.ok) throw new Error(`${x.reason}: ${x.detail}`); return x.data; };

      it("not asked for: no still is taken and the reading has no place for one", async () => {
        const q = rig();
        const r = await data(q.read());
        expect(q.stillRuns()).toEqual([]);
        expect("stills" in r).toBe(false);
        // And asking changes nothing else about the reading.
        const asked = await data(rig().read(() => [1]));
        expect({ ...asked, stills: null }).toEqual({ ...r, stills: null });
      });

      it("the moments are chosen from what was just measured, and the stills are taken last, of the picture measured", async () => {
        const q = rig();
        const told: Parameters<Choose>[0][] = [];
        const r = await data(q.read((a) => { told.push(a); return [0.3, 2.8, 6.3]; }));
        expect(told).toEqual([{ measurements: r.measurements, fingerprint: fingerprintBytes(mp4) }]);
        expect(q.stillRuns().map((x) => [x.args[x.args.indexOf("-ss") + 1], x.args[x.args.indexOf("-map") + 1]])).toEqual([["0.30", "0:0"], ["2.80", "0:0"], ["6.30", "0:0"]]);
        // Every measuring pass has run before the first still.
        const first = q.runs.findIndex((x) => x.args.includes("image2pipe"));
        expect(q.runs.slice(first).every((x) => x.args.includes("image2pipe"))).toBe(true);
        expect(q.runs.slice(0, first).filter((x) => x.args.includes("-af") || x.args.includes("f32le") || x.args.includes("framecrc")).length).toBe(3);
        expect(r.stills).toEqual({ asked: 3, taken: [0.3, 2.8, 6.3].map((atSec) => ({ atSec, media_type: "image/jpeg", data: jpeg.toString("base64") })) });
        // Nothing of a still is in what the store keeps, and nothing about stills is said among the limitations.
        const kept = readingInput(r, "2026-12-05T10:00:00.000Z");
        expect("stills" in kept).toBe(false);
        expect(JSON.stringify(kept)).not.toContain(jpeg.toString("base64").slice(0, 40));
        expect(r.status).toBe("completed");
      });

      it("a picture that is not the file's first stream: the stills are of that picture", async () => {
        const q = rig({ tool: { open: { err: header("00:00:10.00").replace("Stream #0:0: Video", "Stream #0:2: Video"), code: 1 } } });
        await data(q.read(() => [1]));
        expect(q.stillRuns().map((x) => x.args[x.args.indexOf("-map") + 1])).toEqual(["0:2"]);
      });

      it("no moment chosen takes none, and what is not a moment is not asked for", async () => {
        const none = rig();
        expect((await data(none.read(() => []))).stills).toEqual({ asked: 0, taken: [] });
        expect(none.stillRuns()).toEqual([]);
        const junk = rig();
        expect((await data(junk.read(() => [Number.NaN, -1, Number.POSITIVE_INFINITY, "2", null] as unknown as number[]))).stills).toEqual({ asked: 0, taken: [] });
        expect(junk.stillRuns()).toEqual([]);
        const some = rig();
        const r = await data(some.read(() => [Number.NaN, 1.5, -3] as number[]));
        expect([r.stills?.asked, r.stills?.taken.map((t) => t.atSec)]).toEqual([1, [1.5]]);
      });

      it("a choice that throws, fails, is not a list or never comes: no still, said so, and the reading stands", async () => {
        const never = new Promise<number[]>(() => undefined);
        const ways: [string, Choose, number | undefined][] = [
          ["throws", () => { throw new Error("TEST"); }, undefined],
          ["rejects", async () => { throw new Error("TEST"); }, undefined],
          ["not a list", (() => ({ times: [1] })) as unknown as Choose, undefined],
          // Never answers: waited for no longer than what is left of the read's time (30 ms here).
          ["never answers", () => never, READ_MAX_MS - 30],
        ];
        for (const [name, choose, after] of ways) {
          const q = rig({ after });
          const began = Date.now();
          const r = await data(q.read(choose));
          expect([name, r.stills, r.status], name).toEqual([name, { asked: 0, taken: [], note: STILLS_NOTES.notChosen }, "completed"]);
          expect(q.stillRuns(), name).toEqual([]);
          // The wait for a choice that never comes is what was left of the read's time, not the full wait.
          expect(Date.now() - began, name).toBeLessThan(1_500);
        }
        expect(READ_STILLS.askMs).toBe(3_000);
      });

      it("a choice that itself used up what was left: none is taken, and that is what is said", async () => {
        const q = rig({ after: READ_MAX_MS - 2_000 });
        const r = await data(q.read(() => { q.pass(2_000); return [1, 2]; }));
        expect(r.stills).toEqual({ asked: 2, taken: [], note: STILLS_NOTES.noTime });
        expect(q.stillRuns()).toEqual([]);
        // The same when the choice failed as the time ran out: it is the time that is named.
        const late = rig({ after: READ_MAX_MS - 2_000 });
        expect((await data(late.read(() => { late.pass(2_000); throw new Error("TEST"); }))).stills).toEqual({ asked: 0, taken: [], note: STILLS_NOTES.noTime });
      });

      it("a read with stills takes no longer than a read without: stills get only what is left of the read's time", async () => {
        expect(READ_MAX_MS).toBe(195_000);
        // Nothing left: the caller is not even asked.
        for (const after of [READ_MAX_MS, READ_MAX_MS + 5_000]) {
          const q = rig({ after });
          let askedFor = 0;
          const r = await data(q.read(() => { askedFor++; return [1, 2]; }));
          expect([after, askedFor, r.stills, q.stillRuns().length]).toEqual([after, 0, { asked: 0, taken: [], note: STILLS_NOTES.noTime }, 0]);
        }
        // Nine seconds left and four seconds a still: two whole runs, one cut to the second that remains, then none.
        const tight = rig({ after: READ_MAX_MS - 9_000, eachMs: 4_000 });
        const r = await data(tight.read(() => [1, 2, 3, 4, 5]));
        expect(tight.stillRuns().map((x) => x.timeout)).toEqual([4_000, 4_000, 1_000]);
        expect([r.stills?.asked, r.stills?.taken.length, r.stills?.note]).toEqual([5, 3, undefined]);
        expect(READ_MAX_MS - 9_000 + tight.stillRuns().reduce((t, x) => t + x.timeout, 0)).toBeLessThanOrEqual(READ_MAX_MS);
        // All the time in the world: the stills' own limit for all of them together still holds.
        const roomy = rig({ eachMs: 4_000 });
        await data(roomy.read(() => Array.from({ length: 12 }, (_, i) => i * 0.7)));
        expect(roomy.stillRuns().reduce((t, x) => t + x.timeout, 0)).toBe(STILL_LIMITS.allMs);
        expect(roomy.stillRuns().every((x) => x.timeout <= STILL_LIMITS.eachMs)).toBe(true);
      });

      it("a caller with tighter limits has that much less time for stills too", async () => {
        const limits = { scanMs: 10_000, lookMs: 5_000 };
        const all = READ_MAX_MS - (READ_LIMITS.scanMs - 10_000) - (READ_LIMITS.lookMs - 5_000);
        const out = rig({ after: all });
        expect((await data(out.read(() => [1], limits))).stills).toEqual({ asked: 0, taken: [], note: STILLS_NOTES.noTime });
        const justIn = rig({ after: all - 700 });
        await data(justIn.read(() => [1], limits));
        expect(justIn.stillRuns().map((x) => x.timeout)).toEqual([700]);
      });

      it("a still that could not be taken is left out, and the reading stands", async () => {
        const q = rig({ still: (at) => (at === 2.8 ? { code: 1, out: Buffer.alloc(0) } : at === 6.3 ? { stopped: true, code: null } : {}) });
        const r = await data(q.read(() => [0.3, 2.8, 6.3, 9]));
        expect([r.stills?.asked, r.stills?.taken.map((t) => t.atSec), r.status]).toEqual([4, [0.3, 9], "completed"]);
      });

      it("a file that was not read is not asked about stills", async () => {
        const q = rig({ tool: { scan: { code: 1 } } });
        let askedFor = 0;
        const r = await q.read(() => { askedFor++; return [1]; });
        expect([r.ok, askedFor, q.stillRuns().length]).toEqual([false, 0, 0]);
      });
    });
  });

  it("a caller can tighten the reader's limits and never loosen them", async () => {
    const big = serve(new Uint8Array(10), { headers: { "content-length": String(READ_LIMITS.maxBytes + 1) } });
    for (const maxBytes of [READ_LIMITS.maxBytes * 10, Number.POSITIVE_INFINITY, Number.NaN, -1, 0]) {
      const r = await readVideoFile(URL_OK, { fetchImpl: big, bin: "/TEST/none", limits: { maxBytes } });
      expect(!r.ok && r.reason, String(maxBytes)).toBe("too_large");
    }
    const small = await readVideoFile(URL_OK, { fetchImpl: serve(new Uint8Array(2000)), bin: "/TEST/none", limits: { maxBytes: 1000 } });
    expect(!small.ok && small.reason).toBe("too_large");
  });

  it("never throws: a failed fetch, an empty file and a missing tool are each a plain refusal", async () => {
    const boom = (async () => { throw new Error("TEST network down"); }) as unknown as typeof fetch;
    expect(await readVideoFile(URL_OK, { fetchImpl: boom, bin: "/TEST/none" })).toMatchObject({ ok: false, reason: "fetch_failed" });
    expect(await readVideoFile(URL_OK, { fetchImpl: serve(new Uint8Array(0)), bin: "/TEST/none" })).toMatchObject({ ok: false, reason: "fetch_failed" });
    expect(await readVideoFile(URL_OK, { fetchImpl: serve(new Uint8Array(10)), bin: null })).toMatchObject({ ok: false, reason: "no_ffmpeg" });
    // A tool that cannot be run is said to be that.
    expect(await readVideoFile(URL_OK, { fetchImpl: serve(new Uint8Array(10)), bin: "/TEST/none" })).toMatchObject({ ok: false, reason: "read_failed", detail: "The tool that reads video files could not be run." });
  });
});

describe("stills from a file that was already read (stillsOfFile)", () => {
  type Exec = NonNullable<NonNullable<Parameters<typeof stillsOfFile>[2]>["exec"]>;
  const print = (name: string) => fingerprintBytes(made[name]);
  /** The real tool, run as the reader runs it. */
  const real: Exec = (b, args, timeout, maxBuffer) => new Promise((resolve) => {
    execFile(b, args, { encoding: "buffer", timeout, maxBuffer }, (error, stdout, stderr) => {
      const e = error as (Error & { killed?: boolean; code?: unknown }) | null;
      resolve({ out: stdout as Buffer, err: String(stderr ?? ""), code: e ? (typeof e.code === "number" ? e.code : null) : 0, stopped: Boolean(e && e.killed) });
    });
  });
  /** A tool that must never be run. */
  const never = (): { exec: Exec; runs: () => number } => { let n = 0; return { exec: async () => { n++; throw new Error("TEST the tool should not be run"); }, runs: () => n }; };

  withFfmpeg("are the stills a read of the same file takes at the same moments, with nothing measured, and the file is gone afterwards", async () => {
    const before = tempFolders();
    const read = await readVideoFile(URL_OK, { fetchImpl: serve(made["cut.mp4"]), bin, stills: () => [0.5, 3] });
    if (!read.ok) throw new Error(read.detail);
    const runs: string[][] = [];
    const again = await stillsOfFile(URL_OK, { fingerprint: read.data.fingerprint, times: [0.5, 3] }, { fetchImpl: serve(made["cut.mp4"]), bin, exec: (b, args, timeout, max) => { runs.push(args); return real(b, args, timeout, max); } });
    if (!again.ok) throw new Error(again.detail);
    expect([again.asked, again.taken.map((t) => t.atSec)]).toEqual([2, [0.5, 3]]);
    expect(again.taken).toEqual(read.data.stills!.taken);
    expect(again.cost.bytes).toBe(made["cut.mp4"].byteLength);
    // The file is opened once to find its picture, then one run for each still: no pass that measures.
    expect(runs.length).toBe(3);
    expect(runs.slice(1).every((a) => a.includes("image2pipe"))).toBe(true);
    expect(runs.flat().some((a) => /scdet|select=|ebur128|silencedetect|framecrc|f32le/.test(a))).toBe(false);
    expect(tempFolders()).toBe(before);
  }, 60_000);

  withFfmpeg("are of the picture a read measures, not of another picture in the file; a file with no picture gives none", async () => {
    const r = await stillsOfFile(URL_OK, { fingerprint: print("twopics.mp4"), times: [0.5, 3] }, { fetchImpl: serve(made["twopics.mp4"]), bin });
    if (!r.ok) throw new Error(r.detail);
    const pics = r.taken.map((t) => Buffer.from(t.data, "base64"));
    expect(pics).toHaveLength(2);
    // The wide grey picture, the same at both moments; the tall red-then-blue one would differ.
    expect(pics[0].equals(pics[1])).toBe(true);
    const before = tempFolders();
    expect(await stillsOfFile(URL_OK, { fingerprint: print("tone.m4a"), times: [0.5] }, { fetchImpl: serve(made["tone.m4a"]), bin })).toMatchObject({ ok: false, reason: "not_a_video" });
    expect(tempFolders()).toBe(before);
  }, 60_000);

  withFfmpeg("a file that is not the one that was read gives no still: it is never opened, and nothing of it is kept", async () => {
    const before = tempFolders();
    const t = never();
    // The address now serves another video (or the same one changed by a single byte).
    const edited = new Uint8Array(made["cut.mp4"]); edited[edited.byteLength - 1] ^= 1;
    for (const body of [made["silent.mp4"], edited]) {
      const r = await stillsOfFile(URL_OK, { fingerprint: print("cut.mp4"), times: [0.5, 3] }, { fetchImpl: serve(body), bin, exec: t.exec });
      expect(r).toMatchObject({ ok: false, reason: "changed", detail: "The file at this address is not the file that was read, so no still was taken from it." });
      if (!r.ok) expect(r.cost.bytes).toBe(body.byteLength);
    }
    expect([t.runs(), tempFolders()]).toEqual([0, before]);
  });

  it("is fetched under the reader's rules: only an address it may read, no redirect, the same size limit", async () => {
    let calls = 0;
    const counting = (async () => { calls++; return new Response(new Uint8Array(10)); }) as unknown as typeof fetch;
    for (const url of ["https://example.com/TEST.mp4", "http://scontent.cdninstagram.com/TEST.mp4", "file:///etc/passwd", "https://cdninstagram.com.example.com/TEST.mp4", "not a url", ""]) {
      expect(await stillsOfFile(url, { fingerprint: "TEST", times: [1] }, { fetchImpl: counting, bin: "/TEST/none" }), url).toMatchObject({ ok: false, reason: "not_allowed" });
    }
    expect(calls).toBe(0);
    let seen: RequestInit | undefined;
    const spy = (async (_u: unknown, init?: RequestInit) => { seen = init; return new Response(null, { status: 404 }); }) as unknown as typeof fetch;
    expect(await stillsOfFile(URL_OK, { fingerprint: "TEST", times: [1] }, { fetchImpl: spy, bin: "/TEST/none" })).toMatchObject({ ok: false, reason: "fetch_failed", detail: "The file could not be fetched (status 404)." });
    expect(seen?.redirect).toBe("error");
    expect(seen?.signal).toBeInstanceOf(AbortSignal);
    const big = serve(new Uint8Array(10), { headers: { "content-length": String(READ_LIMITS.maxBytes + 1) } });
    expect(await stillsOfFile(URL_OK, { fingerprint: "TEST", times: [1] }, { fetchImpl: big, bin: "/TEST/none" })).toMatchObject({ ok: false, reason: "too_large" });
  });

  it("never throws, and asks for nothing when no moment is asked for", async () => {
    let calls = 0;
    const counting = (async () => { calls++; return new Response(new Uint8Array(10)); }) as unknown as typeof fetch;
    for (const times of [[], [Number.NaN, -1, Number.POSITIVE_INFINITY, "2", null] as unknown as number[]]) {
      expect(await stillsOfFile(URL_OK, { fingerprint: "TEST", times }, { fetchImpl: counting, bin: "/TEST/none" })).toMatchObject({ ok: true, taken: [], asked: 0 });
    }
    expect(calls).toBe(0);
    const boom = (async () => { throw new Error("TEST network down"); }) as unknown as typeof fetch;
    expect(await stillsOfFile(URL_OK, { fingerprint: "TEST", times: [1] }, { fetchImpl: boom, bin: "/TEST/none" })).toMatchObject({ ok: false, reason: "fetch_failed" });
    expect(await stillsOfFile(URL_OK, { fingerprint: "TEST", times: [1] }, { fetchImpl: serve(new Uint8Array(0)), bin: "/TEST/none" })).toMatchObject({ ok: false, reason: "fetch_failed", detail: "The file came back empty." });
    expect(await stillsOfFile(URL_OK, { fingerprint: "TEST", times: [1] }, { fetchImpl: counting, bin: null })).toMatchObject({ ok: false, reason: "no_ffmpeg" });
    // The right file and a tool that breaks: a plain refusal, and the folder it was written to is gone.
    const before = tempFolders();
    const bytes = new Uint8Array([1, 2, 3, 4]);
    expect(await stillsOfFile(URL_OK, { fingerprint: fingerprintBytes(bytes), times: [1] }, { fetchImpl: serve(bytes), bin: "/TEST/fake", exec: async () => { throw new Error("TEST broke"); } })).toMatchObject({ ok: false, reason: "read_failed" });
    expect(await stillsOfFile(URL_OK, { fingerprint: fingerprintBytes(bytes), times: [1] }, { fetchImpl: serve(bytes), bin: "/TEST/fake", exec: async () => ({ out: Buffer.alloc(0), err: "", code: null, stopped: true }) })).toMatchObject({ ok: false, reason: "read_failed", detail: "The file could not be opened in time." });
    expect(tempFolders()).toBe(before);
  });

  it("is held to its own time: stills get only what is left after the fetch and the opening, and none once that is used up", async () => {
    const bytes = new Uint8Array([1, 2, 3, 4]);
    const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8]), Buffer.alloc(300, 7), Buffer.from([0xff, 0xd9])]);
    const opening = "Input #0, mov, from 'video':\n  Duration: 00:00:10.00, start: 0.000000, bitrate: 100 kb/s\n  Stream #0:0(und): Video: h264 (High), yuv420p, 180x320, 30 fps\n";
    const rig = (openMs: number) => {
      let clock = 0;
      const limits: number[] = [];
      const exec: Exec = async (_b, args, timeout) => {
        if (args.includes("image2pipe")) { limits.push(timeout); clock += 1_000; return { out: jpeg, err: "", code: 0, stopped: false }; }
        clock += openMs;
        return { out: Buffer.alloc(0), err: opening, code: 1, stopped: false };
      };
      return { limits, go: () => stillsOfFile(URL_OK, { fingerprint: fingerprintBytes(bytes), times: [1, 2, 3] }, { fetchImpl: serve(bytes), bin: "/TEST/fake", exec, now: () => clock }) };
    };
    const quick = rig(1_000);
    expect(await quick.go()).toMatchObject({ ok: true, asked: 3, taken: [{ atSec: 1 }, { atSec: 2 }, { atSec: 3 }] });
    expect(quick.limits.every((ms) => ms > 0 && ms <= STILL_LIMITS.eachMs)).toBe(true);
    const slow = rig(STILLS_AGAIN_MAX_MS);
    // Used up before a still could be tried: said as a lack of time, which is not the file's fault.
    expect(await slow.go()).toMatchObject({ ok: false, reason: "no_time" });
    expect(slow.limits).toEqual([]);
    // Nearly used up: the stills that fit are taken and the rest are left.
    const tight = rig(STILLS_AGAIN_MAX_MS - 1_500);
    const r = await tight.go();
    expect(r.ok && [r.asked, r.taken.length < 3]).toEqual([3, true]);
    expect(STILLS_AGAIN_MAX_MS).toBe(READ_LIMITS.fetchMs + READ_LIMITS.extentMs + STILL_LIMITS.allMs);
  });
});
