import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { SCRIPT_GUIDE_MARK, editorPrompt, fitScript, followsScript, isFilmedScript, scriptBeats, scriptCheckLines, scriptChecksFor, scriptGuide, scriptIntro, scriptSeconds, scriptSpoken } from "./editorBrief";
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

describe("a timed script's beats", () => {
  it("reads the Salvo's script: five beats, nine on-screen lines, 38 seconds", () => {
    const beats = scriptBeats(salvo);
    expect(beats.map((b) => [b.n, b.from, b.to])).toEqual([[1, 0, 4], [2, 4, 13], [3, 13, 23], [4, 23, 31], [5, 31, 38]]);
    expect(beats.map((b) => b.lines.length)).toEqual([1, 2, 2, 1, 3]);
    expect(beats[1].lines).toEqual(["Christmas Eve + Christmas Day", "Every guest gets a special holiday surprise 🎁"]);
    expect(beats[3].lines).toEqual(["Need catering? There's still time."]);
    expect(beats[4].lines[2]).toBe("Merry Christmas from our family to yours 🎄");
    expect(scriptSeconds(salvo)).toBe(38);
  });

  it("reads the same beats from the script as fitted for the editor", () => {
    expect(scriptBeats(fitScript(salvo, PROMPT_MAX)).map((b) => b.lines)).toEqual(scriptBeats(salvo).map((b) => b.lines));
  });

  it("gives the editor the script's length and line count as guidance", () => {
    const g = scriptGuide(salvo) ?? "";
    expect(g).toContain("about 38 seconds");
    expect(g).toContain("5 beats");
    expect(g).toContain("9 lines in all");
    expect(g).not.toContain("15 to 30");
  });

  it("holds the cut to every on-screen line and the length", () => {
    const lines = scriptCheckLines(salvo);
    expect(lines.length).toBe(11);
    expect(lines.some((l) => l.includes("no ending card"))).toBe(true);
    expect(lines.some((l) => l.includes("Need catering? There's still time."))).toBe(true);
    expect(lines.at(-1)).toContain("38 seconds");
  });

  it("finds no beats in words a person typed", () => {
    const typed = "Make a fast reel of the pizza oven. On screen: say it is fresh. 1. start with the oven 2. end on the box";
    expect(scriptBeats(typed)).toEqual([]);
    expect(scriptSeconds(typed)).toBeNull();
    expect(scriptGuide(typed)).toBeNull();
    expect(scriptCheckLines(typed)).toEqual([]);
  });
  it("one numbered line with times is not a script: no beats, no guidance, no checks", () => {
    const one = '1. 0 to 4s\nOn screen: "Hi"';
    expect(scriptBeats(one)).toEqual([]);
    expect(scriptSeconds(one)).toBeNull();
    expect(scriptGuide(one)).toBeNull();
    expect(scriptCheckLines(one)).toEqual([]);
  });
  it("a length the person chose stands: the script sets the beats and the lines, not the seconds", () => {
    const g = scriptGuide(salvo, { length: false })!;
    expect(g.startsWith(SCRIPT_GUIDE_MARK)).toBe(true);
    expect(g).not.toMatch(/about 38 seconds/);
    expect(g).toMatch(/5 beats/);
    expect(g).toMatch(/9 lines in all/);
    expect(scriptCheckLines(salvo, { length: false }).some((l) => /38 seconds/.test(l))).toBe(false);
    expect(scriptCheckLines(salvo, { length: false })).toHaveLength(10);
  });
  it("the cut is checked only against what the editor was told", () => {
    const guide = `${scriptGuide(salvo)}\n\nThe general guide.`;
    // The script was the guidance: every line, the ending and the length.
    expect(scriptChecksFor({ prompt: salvo, guide })).toHaveLength(11);
    // The person's own words in `prompt`, the script in SOCIA's fuller version of them.
    expect(scriptChecksFor({ prompt: "make it feel warm", expanded: salvo, guide })).toHaveLength(11);
    // A length the person chose: no length line.
    expect(scriptChecksFor({ prompt: salvo, guide: scriptGuide(salvo, { length: false }) })).toHaveLength(10);
    // A reference or a production plan set the video: the script was never the guidance, so nothing is checked.
    expect(scriptChecksFor({ prompt: salvo, guide: "The general guide." })).toEqual([]);
    expect(scriptChecksFor({ prompt: salvo })).toEqual([]);
    expect(scriptChecksFor(null)).toEqual([]);
  });
});

// Noah, 2026-12-23: "Voiceover should be a thing as well". A script's own "Say:" lines are the voiceover script
// the editor offers, for the person to read and approve.
describe("the words a script says", () => {
  it("gives each beat's Say line, in order, one beat to a paragraph", () => {
    const said = scriptSpoken(salvo).split("\n\n");
    expect(said).toHaveLength(5);
    expect(said[0]).toBe("If you're in Nashville this Christmas, stop scrolling. We have a gift for you.");
    expect(said[4]).toBe("Call Salvo's today to place your holiday order, or come give us a try. Merry Christmas from our family to yours.");
  });
  it("still has them after the script is fitted to the editor's limit", () => {
    expect(scriptSpoken(fitScript(salvo, PROMPT_MAX))).toBe(scriptSpoken(salvo));
  });
  it("leaves out a beat where nothing is said, and takes quotes off", () => {
    const body = '1. 0 to 4s\nFilm: the oven.\nOn screen: "Fresh today"\nSay: (none)\n\n2. 4 to 10s\nFilm: the counter.\nOn screen: "Come by"\nSay: "Come by any day this week."';
    expect(scriptSpoken(body)).toBe("Come by any day this week.");
  });
  it("is empty for text that is not a timed script, even when it has a Say line", () => {
    expect(scriptSpoken("Make a fast video of the oven.\nSay: hello there")).toBe("");
    expect(scriptSpoken("1. 0 to 4s\nSay: hello there, come in")).toBe("");
    expect(scriptSpoken(null)).toBe("");
  });
  // qa and sentinel, 2026-12-23.
  it("reads words that start under the heading, quoted lines, and stops at a blank line", () => {
    const beat2 = "\n\n2. 4 to 10s\nFilm: the counter.\nOn screen: \"Come by\"\nSay: Come by any day.";
    expect(scriptSpoken(`1. 0 to 4s\nFilm: the oven.\nSay:\nFresh dough,\nevery single morning.${beat2}`)).toBe("Fresh dough, every single morning.\n\nCome by any day.");
    expect(scriptSpoken(`1. 0 to 4s\nFilm: the oven.\nSay: "Fresh dough." then "Every day."${beat2}`)).toBe("\"Fresh dough.\" then \"Every day.\"\n\nCome by any day.");
    expect(scriptSpoken(`1. 0 to 4s\nFilm: the oven.\nSay: "Salvo's Kitchen" is open tonight.${beat2}`)).toBe("\"Salvo's Kitchen\" is open tonight.\n\nCome by any day.");
    expect(scriptSpoken(`1. 0 to 4s\nFilm: the oven.\nSay: "Fresh dough," says Sal, every single day.${beat2}`)).toBe("\"Fresh dough,\" says Sal, every single day.\n\nCome by any day.");
    expect(scriptSpoken(`1. 0 to 4s\nFilm: the oven.\nSay: "Fresh dough, every day."${beat2}`)).toBe("Fresh dough, every day.\n\nCome by any day.");
    expect(scriptSpoken(`1. 0 to 4s\nFilm: the oven.\nSay: Come to "Salvo's Kitchen" tonight.${beat2}\n\nHashtags: #pizza #nashville`)).toBe("Come to \"Salvo's Kitchen\" tonight.\n\nCome by any day.");
  });
  it("leaves out a direction in brackets", () => {
    const beat2 = "\n\n2. 4 to 10s\nFilm: the counter.\nSay: Come by any day.";
    for (const none of ["[no voiceover]", "(music only)", "None.", "nothing"]) expect(scriptSpoken(`1. 0 to 4s\nFilm: the oven.\nSay: ${none}${beat2}`), none).toBe("Come by any day.");
  });
  it("never reads the Your lines block as a beat", () => {
    expect(scriptSpoken(salvo)).not.toContain("Your lines");
  });
});

describe("what the person wrote above a script's beats", () => {
  it("is the text before the first beat, and empty without a script", () => {
    expect(scriptIntro(`Make it 20 seconds.\n\n${salvo}`)).toContain("Make it 20 seconds.");
    expect(scriptIntro(`Make it 20 seconds.\n\n${salvo}`)).not.toContain("0 to 4s");
    expect(scriptIntro("Make it 20 seconds.")).toBe("");
  });
});

describe("whether a cut follows a script", () => {
  it("goes by SOCIA's own mark at the start of the guidance", () => {
    expect(followsScript({ guide: scriptGuide(salvo) })).toBe(true);
    expect(followsScript({ guide: "Make it feel warm." })).toBe(false);
    expect(followsScript(null)).toBe(false);
  });
});
