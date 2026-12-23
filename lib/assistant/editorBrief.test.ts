import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { editorPrompt, fitScript, isFilmedScript } from "./editorBrief";
import { PROMPT_MAX } from "@/lib/studioClips/reference";

const body = `1. 0 to 2s
Film: phone at eye level, you mid-sentence.
On screen: Stop guessing what to post
Say: If you spend Sunday guessing what to post, watch this.
Transition: cut on action

2. 2 to 8s
Film: screen recording of SOCIA's plan.
Say: SOCIA reads your account and writes the week.

Caption: Stop guessing. #socialmedia
Sound: light beat
Filming notes: face a window.
Editing: fast cuts every 2 seconds, captions low third, punch-in on the hook.
Your lines: If you spend Sunday guessing...`;

describe("editorPrompt", () => {
  const p = editorPrompt({ title: "SOCIA pitch", body }, { approach: "Open on the problem." });

  it("carries the beats and the editing directions, not the caption, sound or read-aloud lines", () => {
    expect(p).toContain("Edit my clips into this video: SOCIA pitch.");
    expect(p).toContain("Open on the problem.");
    expect(p).toContain("Editing: fast cuts every 2 seconds");
    expect(p).toContain("Say: SOCIA reads your account");
    expect(p).toContain("Transition: cut on action");
    expect(p).not.toContain("#socialmedia");
    expect(p).not.toContain("light beat");
    expect(p).not.toContain("Your lines");
  });

  it("fits the editor's prompt limit, cutting the beats at a word", () => {
    const long = editorPrompt({ title: "T", body: `${"Film: a wide shot of the room. ".repeat(200)}\nEditing: slow.` });
    expect(long.length).toBeLessThanOrEqual(PROMPT_MAX);
    expect(long).toContain("Editing: slow.");
    expect(long.endsWith("…")).toBe(true);
  });
});

describe("isFilmedScript", () => {
  it("is a script with shots to film, not a caption or hooks", () => {
    expect(isFilmedScript({ kind: "script", body })).toBe(true);
    expect(isFilmedScript({ kind: "caption", body })).toBe(false);
    expect(isFilmedScript({ kind: "script", body: "Just an outline" })).toBe(false);
    expect(isFilmedScript(null)).toBe(false);
  });
});

// The script Noah handed the editor on 2026-12-23 (five beats, 38 s, about 2,570 characters). The hand-over cut it at
// 1,500 characters, mid-sentence in beat 4, and the video came out without the catering line or the three closing lines.
const salvo = readFileSync(join(__dirname, "fixtures", "salvo-holiday-script.txt"), "utf8");
const onScreen = (t: string) => t.split("\n").filter((l) => /^On screen:/.test(l.trim())).map((l) => l.trim());

describe("fitScript", () => {
  it("returns a script that already fits unchanged", () => {
    expect(fitScript(body, PROMPT_MAX)).toBe(body.trim());
  });

  it("keeps every beat and every on-screen line of a script longer than the limit", () => {
    expect(salvo.length).toBeGreaterThan(PROMPT_MAX);
    const all = onScreen(salvo);
    expect(all.length).toBe(5);
    for (const max of [PROMPT_MAX, 1500, 1200]) {
      const out = fitScript(salvo, max);
      expect(out.length).toBeLessThanOrEqual(max);
      expect(onScreen(out)).toEqual(all);
      for (const head of ["1. 0 to 4s", "2. 4 to 13s", "3. 13 to 23s", "4. 23 to 31s", "5. 31 to 38s"]) expect(out).toContain(head);
      expect(out).toContain("Need catering?");
      expect(out).toContain("Merry Christmas");
    }
  });

  it("drops the blocks after the beats before anything inside a beat", () => {
    const out = fitScript(salvo, PROMPT_MAX);
    expect(out).not.toContain("Your lines:");
    expect(out).toContain("Film:");
  });

  it("never ends in the middle of a line", () => {
    for (const max of [PROMPT_MAX, 1500, 1200, 700]) {
      const out = fitScript(salvo, max);
      const last = (out.split("\n").at(-1) ?? "").replace(/…$/, "");
      expect(salvo.replace(/\r/g, "").split("\n").some((l) => l.trim().endsWith(last.replace(/^(Film|On screen|Say|Transition): /, "")) || l.trim() === last)).toBe(true);
    }
  });

  it("cuts a text that is not a script at its last whole line", () => {
    const text = Array.from({ length: 80 }, (_, i) => `Line ${i + 1} of a long note about the video.`).join("\n");
    const out = fitScript(text, 500);
    expect(out.length).toBeLessThanOrEqual(500);
    expect(out.endsWith(".…")).toBe(true);
    expect(text).toContain(out.slice(0, -1));
  });

  it("the editor prompt for the same script carries every on-screen line", () => {
    const p = editorPrompt({ title: "Salvo's holiday gift and catering", body: salvo });
    expect(p.length).toBeLessThanOrEqual(PROMPT_MAX);
    expect(onScreen(p)).toEqual(onScreen(salvo));
  });
});
