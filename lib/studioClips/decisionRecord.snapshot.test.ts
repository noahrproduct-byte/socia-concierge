// The decision record was added to the two cut functions' saved cut (roadmap 6a, written by workstream D), and the
// flag-off snapshot (__snapshots__/cutFunctions.flag-off.json, pinned by cutKnowledge.wiring.test.ts) was regenerated
// on purpose. This proves the regeneration changed nothing else: the model was sent the same params, the same rows
// were saved, and each saved row is the row before the record (cutFunctions.flag-off.before-record.json, the file as
// it was at 2ae687fd) plus one `edl.decision` field, a valid record made by the separate readers. Its params were
// brought up to the cut prompt of 2026-12-11 (story first, speed, the stopwatch line; the Dough to box test) and of
// 2026-12-15 (a line names the words it goes with): the
// saved rows are still the ones of 2ae687fd.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { readDecision } from "@/lib/creativeDecision/record";

const here = fileURLToPath(new URL(".", import.meta.url));
type Snap = { params: unknown[]; saved: { edl: Record<string, unknown> }[] };
const read = (name: string): Snap => JSON.parse(readFileSync(join(here, "__snapshots__", name), "utf8"));

describe("the flag-off snapshot, regenerated for the decision record", () => {
  const now = read("cutFunctions.flag-off.json");
  const before = read("cutFunctions.flag-off.before-record.json");

  it("the model was sent exactly the same params", () => {
    expect(now.params).toEqual(before.params);
    expect(JSON.stringify(now.params)).toBe(JSON.stringify(before.params));
  });

  it("every saved row is the row before plus the record, and nothing else", () => {
    expect(now.saved).toHaveLength(before.saved.length);
    expect(now.saved.length).toBeGreaterThan(1);
    now.saved.forEach((row, i) => {
      const { decision, ...edl } = row.edl;
      // The record is the last field of the cut, so without it the row is the old one byte for byte.
      expect(JSON.stringify({ ...row, edl })).toBe(JSON.stringify(before.saved[i]));
      const record = readDecision(decision);
      expect(record, `row ${i}`).not.toBeNull();
      expect(record!.madeBy).toBe("separate_readers");
      // EDITING_KNOWLEDGE off: no library was read, the record says why, and it does not show that as none.
      for (const k of ["personal_dna", "professional", "competitive", "capabilities"] as const) expect(record!.inputs[k]).toEqual({ status: "not_read", count: null, unit: null, notRead: "off" });
      expect(record!.properties).toEqual([]);
    });
  });

  it("the cut from a brief and the suggested post say which readers classified them", () => {
    const [brief, post] = now.saved.map((r) => readDecision(r.edl.decision)!);
    expect(brief.classification).toMatchObject({ scheme: "edit_style", by: "pick_style" });
    expect(brief.inputs.instruction).toEqual({ status: "present", count: 1, unit: "parts" });
    expect(post.inputs.instruction).toEqual({ status: "absent", count: 0, unit: "parts" });
    expect(post.classification).toMatchObject({ scheme: "edit_style", by: "pick_style" });
  });
});
