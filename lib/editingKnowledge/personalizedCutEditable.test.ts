// A cut made with a brand's confirmed preferences stays an ordinary, editable cut (brief section 29, test 22). The
// cut is personalised by the real rule (./personalize.ts personalizeEdl, from a package the real retrieval made) and
// then goes through what the editor's save does to an edited cut (lib/studioClips/edl.ts revalidateEdl, called by
// lib/studioClips/server.ts saveBuildEdl). What is checked: every field a preference set is a plain field of the
// cut, kept through a save; a person's edit to any of them, and to a shot's length, is what is saved; nothing is
// added to the cut that could hold a field in place; and the save does not apply the preferences again. Pure; no
// model, no database.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { FIXTURE_CLIPS } from "@/lib/studioClips/opportunityEdl.fixtures";
import { revalidateEdl, validateEdl, type ClipForEdl } from "@/lib/studioClips/edl";
import { DEFAULT_STYLE } from "@/lib/studioClips/style";
import type { Edl } from "@/lib/studioClips/types";
import { personalizeEdl, type PersonalizeChange } from "./personalize";
import { retrieveEditingContext } from "./retrieve";
import { WS_A, WS_B, brandAPrefs, brandBPrefs, deps } from "./testFixtures";

const forEdl: ClipForEdl[] = FIXTURE_CLIPS.map((c) => ({
  id: c.id, position: c.position, durationSec: c.durationSec, words: c.transcript?.words ?? null, silences: null,
  medianLuma: null, warmth: null, brightness: null, contrastLevel: null, rmsDb: null, audioLevel: null, hasSpeech: Boolean(c.transcript?.words.length),
}));
const words = Object.fromEntries(forEdl.map((c) => [c.id, c.words]));

/** A new cut in the clean default look: a talking shot, then a shot of the plate, with captions and one line. */
function cut(): Edl {
  const { edl } = validateEdl({
    segments: [{ clipId: "clip-a", in: 0.4, out: 4.6 }, { clipId: "clip-b", in: 1, out: 4 }],
    text: [{ at: 0, end: 2, text: "the morning dish", role: "opening" }], enhance: [], cta: null, music: null, caption: "TEST caption", notes: [],
  }, forEdl);
  edl.captions = { source: "transcript" };
  edl.style = JSON.parse(JSON.stringify(DEFAULT_STYLE));
  edl.emphasis = ["morning"];
  return edl;
}

/** The cut personalised for a brand, by the real retrieval and rule, and stored as a save stores it. */
async function personalised(brand: "A" | "B") {
  const pkg = await retrieveEditingContext({ brandId: brand === "A" ? WS_A : WS_B, brief: { prompt: "TEST a video" } }, deps({ prefs: brand === "A" ? brandAPrefs() : brandBPrefs() }));
  const p = personalizeEdl(cut(), pkg, { words });
  return { changes: p.changes, made: p.edl, stored: revalidateEdl(p.edl, forEdl).edl };
}

/** The editor fields a change set ("style.textBox, style.captions.textBox" is two). */
const fieldsOf = (c: PersonalizeChange) => c.field.split(", ");
const get = (edl: Edl, field: string): unknown => field.split(".").reduce<unknown>((o, k) => (o && typeof o === "object" ? (o as Record<string, unknown>)[k] : undefined), edl);
function set(edl: Edl, field: string, value: unknown) {
  const keys = field.split(".");
  const last = keys.pop()!;
  const at = keys.reduce<Record<string, unknown>>((o, k) => o[k] as Record<string, unknown>, edl as unknown as Record<string, unknown>);
  at[last] = value;
}
/** What a person picks instead, for every editor field a preference can set. A field missing here fails the test. */
const PERSON: Record<string, unknown> = {
  "style.font": "montserrat",
  "style.textBox": "outline",
  "style.captions.textBox": "outline",
  "style.captions.box": "flip",
  "style.captions.preset": "karaoke",
  "style.captions.position": "bottom",
  "style.captions.highlight": "#00ff88",
  emphasis: ["dish"],
};
const personValue = (edl: Edl, field: string) => (PERSON[field] === "flip" ? !get(edl, field) : PERSON[field]);
const clone = (e: Edl): Edl => JSON.parse(JSON.stringify(e));
const shot = (e: Edl) => e.segments.find((s) => s.clipId === "clip-b")!;

describe("a cut made with confirmed preferences stays editable", () => {
  for (const brand of ["A", "B"] as const) {
    it(`brand ${brand}: every field a preference set is a plain field of the cut, kept as set through a save`, async () => {
      const { changes, made, stored } = await personalised(brand);
      expect(changes.length).toBeGreaterThan(2);
      for (const c of changes) for (const f of fieldsOf(c)) {
        expect(Object.hasOwn(PERSON, f), `no edit is tried for ${f}`).toBe(true);
        // Kept through the save: the stored cut has the field as the rule left it.
        expect(get(stored, f), f).toEqual(get(made, f));
      }
      // Nothing that could hold a field in place: the cut has the same fields as a cut nobody personalised, and its
      // record of what was applied is a note in words, not a field the editor reads.
      const plain = revalidateEdl(cut(), forEdl).edl;
      expect(Object.keys(stored).filter((k) => k !== "emphasis").sort()).toEqual(Object.keys(plain).filter((k) => k !== "emphasis").sort());
      expect(Object.keys(stored.style!).sort()).toEqual(Object.keys(plain.style!).sort());
      expect(JSON.stringify(stored)).not.toMatch(/"(lock|locked|pinned|fromPreference|preferenceId|provenance)"/);
    });

    it(`brand ${brand}: the person's edit to a caption style and a shot's length is what is saved; the other preference fields are kept, and saving again changes nothing`, async () => {
      const { changes, stored } = await personalised(brand);
      expect(changes.some((c) => c.path === "captions.style")).toBe(true);
      const before = shot(stored);
      const edited = clone(stored);
      edited.style!.captions.preset = "karaoke";
      shot(edited).out = before.out - 1;
      const saved = revalidateEdl(edited, forEdl).edl;
      expect(saved.style!.captions.preset).toBe("karaoke");
      expect(shot(saved).out).toBeCloseTo(before.out - 1, 2);
      // Nothing else a preference set was lost or put back.
      for (const c of changes) for (const f of fieldsOf(c)) if (f !== "style.captions.preset") expect(get(saved, f), f).toEqual(get(stored, f));
      // A second save of the saved cut is the same cut: the preference is not applied again over the person's choice.
      expect(revalidateEdl(clone(saved), forEdl).edl).toEqual(saved);
    });

    it(`brand ${brand}: every field a preference set can be changed by the person, and the change is what is saved`, async () => {
      const { changes, stored } = await personalised(brand);
      const edited = clone(stored);
      const fields = [...new Set(changes.flatMap(fieldsOf))];
      const wanted = Object.fromEntries(fields.map((f) => [f, personValue(stored, f)]));
      for (const f of fields) set(edited, f, wanted[f]);
      const saved = revalidateEdl(edited, forEdl).edl;
      for (const f of fields) {
        expect(get(saved, f), f).toEqual(wanted[f]);
        expect(get(saved, f), `${f} differs from what the preference set`).not.toEqual(get(stored, f));
      }
    });
  }

  it("the editor's save runs the save's validation only: no personalisation is applied to a saved edit", () => {
    const src = readFileSync(join(process.cwd(), "lib/studioClips/server.ts"), "utf8");
    const start = src.indexOf("export async function saveBuildEdl(");
    expect(start).toBeGreaterThan(-1);
    const body = src.slice(start, src.indexOf("\nexport ", start + 10));
    expect(body).toMatch(/revalidateEdl\(edited, forEdl\)/);
    expect(body).not.toMatch(/personali[sz]ed?\(|personalizeEdl\(|knowledgeForCut\(/);
  });
});
