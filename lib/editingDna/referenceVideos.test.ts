import { describe, expect, it } from "vitest";
import { REFERENCE_WORDS, coverHostOk, coverOf, parseReferenceLink, referenceRow, sourceOfRow } from "./referenceVideos";
import { dnaVideoInput, isReference, OWN_ORIGINS } from "./types";

describe("a pasted link", () => {
  it("an Instagram Reel or a YouTube video becomes its platform and id, with the link rebuilt from the id", () => {
    expect(parseReferenceLink("https://www.instagram.com/reel/TESTabc12/?igsh=x")).toEqual({ platform: "instagram", id: "TESTabc12", link: "https://www.instagram.com/reel/TESTabc12/" });
    expect(parseReferenceLink("https://www.instagram.com/someone/reel/TESTabc12/")).toMatchObject({ platform: "instagram", id: "TESTabc12" });
    for (const raw of ["https://www.youtube.com/watch?v=TESTyt00001&t=3", "https://youtu.be/TESTyt00001", "https://m.youtube.com/shorts/TESTyt00001"]) {
      expect(parseReferenceLink(raw)).toEqual({ platform: "youtube", id: "TESTyt00001", link: "https://www.youtube.com/watch?v=TESTyt00001" });
    }
  });

  it("anything else is not a reference: other hosts, plain http, a profile, a bad id, a password in the address", () => {
    for (const raw of ["https://evil.example/reel/TESTabc12/", "http://youtu.be/TESTyt00001", "https://www.instagram.com/someone/", "https://youtu.be/short", "https://u:p@www.youtube.com/watch?v=TESTyt00001", "https://www.youtube.com.evil.example/watch?v=TESTyt00001", "", 42, null]) {
      expect(parseReferenceLink(raw)).toBeNull();
    }
  });

  it("a stored row's key gives back the same video", () => {
    expect(sourceOfRow({ platform: "youtube", sourceRef: "yt:TESTyt00001" })).toEqual(parseReferenceLink("https://youtu.be/TESTyt00001"));
    expect(sourceOfRow({ platform: "instagram", sourceRef: "TEST-own" })).toBeNull();
  });
});

describe("what is stored: the identifier only", () => {
  it("a reference row holds no file, frame, cover copy, caption, account, number or reading, and says so", () => {
    const row = dnaVideoInput.parse(referenceRow(parseReferenceLink("https://www.instagram.com/reel/TESTabc12/")!, false));
    expect(row).toMatchObject({ origin: "selected_reference", platform: "instagram", sourceRef: "ig:TESTabc12", permalink: "https://www.instagram.com/reel/TESTabc12/", fingerprint: null, analysisStatus: "unavailable", metrics: {}, measurements: {}, characteristics: {}, observations: [], cost: {}, format: null });
    expect(row.availability).toEqual({ metadata: false, thumbnail: false, footage: false, audio: false, transcript: false });
    expect(row.limitations).toEqual([REFERENCE_WORDS.linkOnly]);
    expect(isReference(row.origin)).toBe(true);
    expect(OWN_ORIGINS).not.toContain(row.origin);
  });

  it("a look on record is said only when there is one", () => {
    expect(referenceRow(parseReferenceLink("https://www.instagram.com/reel/TESTabc12/")!, true).limitations).toContain(REFERENCE_WORDS.lookOnRecord);
  });
});

describe("covers by reference", () => {
  it("YouTube's own image for the id; none for Instagram, which serves a cover only with a fresh read", () => {
    expect(coverOf({ platform: "youtube", id: "TESTyt00001" })).toBe("https://i.ytimg.com/vi/TESTyt00001/hqdefault.jpg");
    expect(coverOf({ platform: "instagram", id: "TESTabc12" })).toBeNull();
  });

  it("only an https image on a platform's own image server is drawn", () => {
    expect(coverHostOk("https://i.ytimg.com/vi/TESTyt00001/hqdefault.jpg")).not.toBeNull();
    expect(coverHostOk("https://scontent.cdninstagram.com/v/x.jpg")).not.toBeNull();
    for (const bad of ["http://i.ytimg.com/x.jpg", "https://evil.example/x.jpg", "https://cdninstagram.com.evil.example/x.jpg", "javascript:alert(1)", null]) expect(coverHostOk(bad)).toBeNull();
  });
});

describe("copy", () => {
  it("sentence case, no dashes, nothing promised that is not done", () => {
    for (const s of Object.values(REFERENCE_WORDS)) {
      expect(s).not.toMatch(/[—–]/);
      expect(s[0]).toBe(s[0].toUpperCase());
    }
    expect(REFERENCE_WORDS.lead).toMatch(/never counted as what this brand does/);
    expect(REFERENCE_WORDS.lead).toMatch(/starts no paid look/);
  });
});
