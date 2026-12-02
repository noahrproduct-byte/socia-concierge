import { describe, expect, it } from "vitest";
import { countedOnce, sameFile } from "./evidence";

type Row = Parameters<typeof countedOnce>[0][number];
const row = (id: string, over: Partial<Row> = {}): Row => ({ id, origin: "connected", fingerprint: null, excludedAt: null, createdAt: `2026-12-01T10:00:0${id.length}.000Z`, ...over });
const ids = (rows: Row[]) => countedOnce(rows).map((r) => r.id);

describe("each file is counted once", () => {
  it("rows with the same file in one class are one video: the earliest stored", () => {
    const rows = [row("b", { fingerprint: "F", createdAt: "2026-12-01T10:00:05.000Z" }), row("a", { fingerprint: "F", createdAt: "2026-12-01T10:00:01.000Z" }), row("c", { fingerprint: "G" })];
    expect(ids(rows)).toEqual(["a", "c"]);
  });

  it("does not change when a later copy arrives, or with the order the rows come in", () => {
    const a = row("a", { fingerprint: "F", createdAt: "2026-12-01T10:00:01.000Z" });
    const later = row("z", { fingerprint: "F", createdAt: "2026-12-01T11:00:00.000Z" });
    expect(ids([a])).toEqual(["a"]);
    expect(ids([a, later])).toEqual(["a"]);
    expect(ids([later, a])).toEqual(["a"]);
  });

  it("breaks a tie on the moment of storing by id, so the answer is always the same", () => {
    const t = "2026-12-01T10:00:00.000Z";
    expect(ids([row("m", { fingerprint: "F", createdAt: t }), row("k", { fingerprint: "F", createdAt: t })])).toEqual(["k"]);
  });

  it("the brand's own videos and the customer's references are counted apart", () => {
    const rows = [row("own", { fingerprint: "F" }), row("upl", { origin: "own_upload", fingerprint: "F", createdAt: "2026-12-01T12:00:00.000Z" }), row("ref", { origin: "selected_reference", fingerprint: "F" })];
    expect(ids(rows).sort()).toEqual(["own", "ref"]);
  });

  it("a file the customer excluded under any post is out under every post", () => {
    const rows = [row("a", { fingerprint: "F", createdAt: "2026-12-01T10:00:01.000Z" }), row("b", { fingerprint: "F", createdAt: "2026-12-01T10:00:02.000Z", excludedAt: "2026-12-01T10:05:00.000Z" })];
    expect(ids(rows)).toEqual([]);
    // Excluding a reference of the same file does not take the brand's own video out.
    expect(ids([row("own", { fingerprint: "F" }), row("ref", { origin: "selected_reference", fingerprint: "F", excludedAt: "2026-12-01T10:05:00.000Z" })])).toEqual(["own"]);
  });

  it("a row with no fingerprint counts by itself, and not at all when excluded", () => {
    expect(ids([row("a"), row("b"), row("c", { excludedAt: "2026-12-01T10:05:00.000Z" })])).toEqual(["a", "b"]);
  });

  it("keeps the order it was given", () => {
    const rows = [row("3", { fingerprint: "X" }), row("1"), row("2", { fingerprint: "Y" })];
    expect(ids(rows)).toEqual(["3", "1", "2"]);
  });
});

describe("which other rows hold the same file", () => {
  const rows = [row("own", { fingerprint: "F" }), row("upl", { origin: "own_upload", fingerprint: "F" }), row("ref", { origin: "selected_reference", fingerprint: "F" }), row("x", { fingerprint: "G" })];
  it("are named by class, never the row itself", () => {
    expect(sameFile(rows[0], rows)).toEqual({ sameClass: ["upl"], otherClass: ["ref"] });
    expect(sameFile(rows[2], rows)).toEqual({ sameClass: [], otherClass: ["own", "upl"] });
  });
  it("is nobody for a row whose file SOCIA has not had", () => {
    expect(sameFile(row("n"), rows)).toEqual({ sameClass: [], otherClass: [] });
  });
});
