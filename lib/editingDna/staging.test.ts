import { describe, expect, it } from "vitest";
import { marksInForce, setAsideIds, standingOf } from "./staging";
import type { SetAsideMark } from "./store";
import { CHANGES_NOW, changeNowAsk, removalSaidAt, removeAsk, removeNowAsk, rowActions, savedWords, stageWords } from "./words";

const mark = (preferenceId: string, replacedBy: string | null = null): SetAsideMark => ({ preferenceId, reason: replacedBy ? "replaced" : "removed", replacedBy, setBy: "TEST-owner", at: "2026-12-05T12:00:00.000Z" });
const pref = (id: string, status = "active") => ({ id, status }) as { id: string; status: "active" };

describe("which marks hold", () => {
  it("a mark holds while its preference is part of the brand; a replacement's only while the replacement is too", () => {
    const prefs = [pref("a"), pref("b"), pref("b2"), pref("c"), pref("c2", "removed"), pref("gone", "removed")];
    const marks = [mark("a"), mark("b", "b2"), mark("c", "c2"), mark("gone"), mark("never-listed")];
    expect(marksInForce(marks, prefs).map((m) => m.preferenceId)).toEqual(["a", "b"]);
    // What a cut leaves unread: a removed one, and a replaced one whose replacement stands. "c" came back when "c2" was removed.
    expect(setAsideIds(marks, prefs)).toEqual(["a", "b"]);
    expect(setAsideIds([], prefs)).toEqual([]);
    expect(setAsideIds(marks, [])).toEqual([]);
    // A replacement that is not among the brand's preferences at all stands in for nothing.
    expect(setAsideIds([mark("a", "elsewhere")], prefs)).toEqual([]);
  });

  it("how a preference stands follows from where it was made, its mark, and whether the profile is confirmed", () => {
    const of = (madeHere: boolean, setAside: boolean, confirmed: boolean) => standingOf({ madeHere, setAside }, confirmed);
    expect([of(false, false, false), of(false, false, true)]).toEqual(["used", "used"]);
    expect([of(true, false, false), of(true, false, true)]).toEqual(["held", "used"]);
    expect([of(false, true, false), of(false, true, true)]).toEqual(["leaving", "set_aside"]);
  });
});

type Row = Parameters<typeof rowActions>[0];
const row = (over: Partial<Row> = {}): Row => ({ name: "TEST pace", madeHere: false, standing: "stated", stage: "used", setAside: null, replaces: null, range: { path: "pacing.cutsPerMin", min: 20, max: 30 }, ...over });

describe("what a preference's row says about how it stands", () => {
  it("one sentence for each state, naming what takes its place where something does", () => {
    expect(stageWords(row())).toBe("");
    expect(stageWords(row({ stage: "held", madeHere: true }))).toBe("Not used until you confirm your editing style.");
    expect(stageWords(row({ stage: "held", madeHere: true, replaces: "TEST old pace" }))).toBe('Not used until you confirm your editing style. It then takes the place of "TEST old pace".');
    expect(stageWords(row({ stage: "used", madeHere: true, replaces: "TEST old pace" }))).toBe('Used in place of "TEST old pace".');
    expect(stageWords(row({ stage: "leaving", setAside: { reason: "removed", by: null } }))).toBe("Still used on this brand's videos today. It stops being used when you confirm your editing style.");
    expect(stageWords(row({ stage: "leaving", setAside: { reason: "replaced", by: "TEST new pace" } }))).toBe('Still used on this brand\'s videos today. When you confirm your editing style, "TEST new pace" is used in its place.');
    expect(stageWords(row({ stage: "set_aside", setAside: { reason: "removed", by: null } }))).toBe("No longer used.");
    expect(stageWords(row({ stage: "set_aside", setAside: { reason: "replaced", by: "TEST new pace" } }))).toBe('No longer used: "TEST new pace" is used in its place.');
    // A changed copy keeps its original's name: the two are told apart in words, never as "X is used in place of X".
    expect(stageWords(row({ stage: "leaving", setAside: { reason: "replaced", by: "TEST pace" } }))).toBe("Still used on this brand's videos today. When you confirm your editing style, your changed version is used in its place.");
    expect(stageWords(row({ stage: "set_aside", setAside: { reason: "replaced", by: "TEST pace" } }))).toBe("No longer used: your changed version is used in its place.");
    expect(stageWords(row({ stage: "held", madeHere: true, replaces: "TEST pace" }))).toBe("Not used until you confirm your editing style. It then takes the place of the version in use before it.");
    expect(stageWords(row({ stage: "used", madeHere: true, replaces: "TEST pace" }))).toBe("Used in place of the version in use before it.");
    expect(removeAsk(row({ madeHere: true, stage: "used", replaces: "TEST pace" }), true).body).toBe("It is no longer read when SOCIA makes a new cut for this brand. The version in use before it is used again in its place. Its history is kept.");
    for (const st of ["leaving", "set_aside", "held", "used"] as const) expect(stageWords(row({ stage: st, madeHere: st === "held" || st === "used", setAside: st === "leaving" || st === "set_aside" ? { reason: "replaced", by: "TEST pace" } : null, replaces: st === "held" || st === "used" ? "TEST pace" : null })), st).not.toContain('"TEST pace"');
    // A replacement whose name could not be read is still said to exist.
    expect(stageWords(row({ stage: "set_aside", setAside: { reason: "replaced", by: null } }))).toBe("No longer used: another preference is used in its place.");
  });

  it("never says a preference a cut reads today is not used, or the other way round", () => {
    for (const confirmed of [true, false]) for (const madeHere of [true, false]) for (const aside of [null, { reason: "removed" as const, by: null }, { reason: "replaced" as const, by: "TEST x" }]) {
      if (madeHere && aside) continue; // a preference made on the screen is removed, never marked
      const stage = standingOf({ madeHere, setAside: Boolean(aside) }, confirmed);
      const said = stageWords(row({ madeHere, stage, setAside: aside }));
      // What a cut reads: before confirmation everything not made on the screen; after it everything not set aside.
      const read = confirmed ? !aside : !madeHere;
      const where = `${confirmed} ${madeHere} ${JSON.stringify(aside)}: ${said}`;
      if (read) expect(said, where).not.toMatch(/^Not used|^No longer used/);
      else expect(said, where).toMatch(/^Not used|^No longer used/);
      if (read && aside) expect(said, where).toMatch(/^Still used/);
    }
  });
});

describe("what a preference's row offers", () => {
  it("in use: remove, and its numbers where it holds one range; 'now' only where staging would hold the customer's own change back", () => {
    expect(rowActions(row(), false)).toEqual({ remove: true, back: null, removeNow: false, changeNumbers: true, changeNow: true, editorToday: true });
    // After confirmation a save applies anyway, so there is no "now".
    expect(rowActions(row(), true)).toMatchObject({ changeNumbers: true, changeNow: false });
    // Made on the screen: nothing reads it before confirmation, so there is nothing to do "now".
    expect(rowActions(row({ madeHere: true, stage: "held" }), false)).toMatchObject({ remove: true, changeNumbers: true, changeNow: false });
    // Something SOCIA noticed is never changed where it is.
    expect(rowActions(row({ standing: "observed" }), false)).toMatchObject({ remove: true, changeNumbers: true, changeNow: false });
    expect(rowActions(row({ range: null }), false)).toMatchObject({ remove: true, changeNumbers: false, changeNow: false });
  });

  it("set aside: only its way back, and before confirmation the way to do it now; replaced: nothing, its replacement is what is changed", () => {
    expect(rowActions(row({ stage: "leaving", setAside: { reason: "removed", by: null } }), false)).toEqual({ remove: false, back: "Keep it", removeNow: true, changeNumbers: false, changeNow: false, editorToday: true });
    expect(rowActions(row({ stage: "set_aside", setAside: { reason: "removed", by: null } }), true)).toEqual({ remove: false, back: "Use it again", removeNow: false, changeNumbers: false, changeNow: false, editorToday: false });
    for (const confirmed of [true, false]) expect(rowActions(row({ setAside: { reason: "replaced", by: "TEST x" } }), confirmed)).toEqual({ remove: false, back: null, removeNow: false, changeNumbers: false, changeNow: false, editorToday: !confirmed });
    expect(rowActions(row({ standing: "this_project_only" }), false)).toEqual({ remove: false, back: null, removeNow: false, changeNumbers: false, changeNow: false, editorToday: true });
    // "Now" is the customer's word about their own preference: something SOCIA noticed that is set to be taken out can be kept, not removed now.
    expect(rowActions(row({ standing: "observed", stage: "leaving", setAside: { reason: "removed", by: null } }), false)).toMatchObject({ back: "Keep it", removeNow: false });
    expect(rowActions(row({ standing: "rejected", stage: "leaving", setAside: { reason: "removed", by: null } }), false)).toMatchObject({ back: "Keep it", removeNow: true });
  });

  it("says what the editor does with it today only of a preference a cut can still read", () => {
    // Set aside under a confirmed profile, no cut reads it: the row must not go on to say what the editor does with it.
    for (const reason of ["removed", "replaced"] as const) {
      expect(rowActions(row({ stage: "set_aside", setAside: { reason, by: "TEST x" } }), true).editorToday).toBe(false);
      // Before confirmation it is still read today, so it still says.
      expect(rowActions(row({ stage: "leaving", setAside: { reason, by: "TEST x" } }), false).editorToday).toBe(true);
    }
    for (const confirmed of [true, false]) for (const madeHere of [true, false]) expect(rowActions(row({ madeHere }), confirmed).editorToday).toBe(true);
  });

  it("the line about a removal is said where there is still something to say it on", () => {
    // Set aside: its row stays, and the line is on it. Removed (made on the screen, or removed now): at the head of the list.
    expect(removalSaidAt({ id: "a", madeHere: false, standing: "stated" })).toBe("pref:a");
    expect(removalSaidAt({ id: "a", madeHere: false, standing: "observed" })).toBe("pref:a");
    expect(removalSaidAt({ id: "a", madeHere: true, standing: "stated" })).toBe("preferences");
    expect(removalSaidAt({ id: "a", madeHere: false, standing: "stated" }, true)).toBe("preferences");
  });
});

describe("what is asked before, and said after", () => {
  it("removing a preference a cut reads says it stays in use until confirmation; doing it now says it changes editing today", () => {
    expect(removeAsk(row(), false)).toEqual({ title: 'Remove "TEST pace"?', body: "It stays in use on this brand's videos until you confirm your editing style, and stops being used then. You can keep it after all, unless you have made another preference about the same thing by then.", label: "Remove", danger: true });
    expect(removeAsk(row(), true).body).toBe("It is no longer read when SOCIA makes a new cut for this brand. You can use it again later, unless you have made another preference about the same thing by then.");
    // The way back is promised "at any time" only where it is never refused: for something SOCIA noticed.
    for (const standing of ["observed", "inferred"]) {
      expect(removeAsk(row({ standing }), false).body, standing).toBe("It stays in use on this brand's videos until you confirm your editing style, and stops being used then. You can keep it after all at any time.");
      expect(removeAsk(row({ standing }), true).body, standing).toBe("It is no longer read when SOCIA makes a new cut for this brand. You can use it again at any time.");
    }
    for (const standing of ["stated", "rejected"]) for (const confirmed of [false, true]) expect(removeAsk(row({ standing }), confirmed).body, standing).not.toMatch(/at any time/);
    expect(removeAsk(row({ madeHere: true, stage: "held" }), false).body).toBe("It is taken out of your editing style. Its history is kept.");
    expect(removeAsk(row({ madeHere: true, stage: "held", replaces: "TEST old" }), false).body).toBe('It is taken out of your editing style. "TEST old" stays as it is. Its history is kept.');
    expect(removeAsk(row({ madeHere: true, stage: "used", replaces: "TEST old" }), true).body).toBe('It is no longer read when SOCIA makes a new cut for this brand. "TEST old" is used again in its place. Its history is kept.');
    expect(CHANGES_NOW).toBe("This changes how SOCIA edits this brand's videos from the next cut on, before you have confirmed your editing style.");
    expect(removeNowAsk(row())).toEqual({ title: 'Remove "TEST pace" now?', body: `${CHANGES_NOW} Its history is kept.`, label: "Remove now", danger: true });
    expect(changeNowAsk(row())).toEqual({ title: 'Change "TEST pace" now?', body: `${CHANGES_NOW} Cuts already made stay as they are.`, label: "Save and use now", danger: false });
  });

  it("what is said after a save matches what was done: staged, applied from the next cut, or done now", () => {
    expect(savedWords("remove", row(), false)).toBe("Set to be taken out. It stays in use until you confirm your editing style.");
    expect(savedWords("remove", row(), true)).toBe("Taken out. It is no longer used, from the next cut on.");
    expect(savedWords("remove", row(), false, true)).toBe("Removed. It is no longer used, from the next cut on.");
    expect(savedWords("remove", row({ madeHere: true }), false)).toBe("Removed.");
    expect(savedWords("range", row(), false)).toBe("Saved as a new preference. The one it replaces stays in use until you confirm your editing style.");
    expect(savedWords("range", row(), true)).toBe("Saved as a new preference. It is used in place of the old one from the next cut on.");
    expect(savedWords("range", row(), false, true)).toBe("Saved. It is used from the next cut on.");
    expect(savedWords("range", row({ madeHere: true }), false)).toBe("Saved.");
    expect(savedWords("range", row({ madeHere: true }), true)).toBe("Saved. It is used from the next cut on.");
    expect(savedWords("back", row(), false)).toBe("Kept. It stays in use as before.");
    expect(savedWords("back", row(), true)).toBe("It is used again from the next cut on.");
    // Nothing said before confirmation claims a cut has changed, unless it was done now.
    for (const what of ["remove", "range", "back"] as const) for (const madeHere of [true, false]) expect(savedWords(what, row({ madeHere }), false), `${what} ${madeHere}`).not.toMatch(/from the next cut on/);
  });

  it("every sentence is whole, in sentence case, with no dash standing in for a pause", () => {
    const all = [CHANGES_NOW, removeAsk(row(), false).body, removeAsk(row(), true).body, removeNowAsk(row()).body, changeNowAsk(row()).body, stageWords(row({ stage: "leaving", setAside: { reason: "removed", by: null } })), savedWords("range", row(), false)];
    for (const s of all) { expect(s).toMatch(/^[A-Z].*\.$/); expect(s).not.toMatch(/—|–|undefined|NaN/); }
  });
});
