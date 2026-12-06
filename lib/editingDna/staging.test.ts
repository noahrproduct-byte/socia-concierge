import { describe, expect, it } from "vitest";
import { marksInForce, setAsideIds, standingOf } from "./staging";
import type { SetAsideMark } from "./store";
import { CHANGES_NOW, changeNowAsk, removalSaidAt, removeAsk, removeNowAsk, rowActions, savedWords, stageWords, CONFLICT_CHOICES, conflictLead, conflictSaved, customizeAsk, inConflict, keptWords, adoptDiscoveredAsk, ownAgrees, ownAgreesWords, awaitsAnswer, alsoWords, canCustomize } from "./words";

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

describe("a preference made on the screen that is set aside (part 13b: only where its removal could not be written)", () => {
  it("is never said to be still used today: no cut reads it before confirmation", () => {
    expect([standingOf({ madeHere: true, setAside: true }, false), standingOf({ madeHere: true, setAside: true }, true)]).toEqual(["set_aside", "set_aside"]);
    expect([standingOf({ madeHere: false, setAside: true }, false), standingOf({ madeHere: false, setAside: true }, true)]).toEqual(["leaving", "set_aside"]);
    expect(stageWords({ name: "TEST a", stage: standingOf({ madeHere: true, setAside: true }, false), setAside: { reason: "replaced", by: "TEST b" }, replaces: null })).toBe('No longer used: "TEST b" is used in its place.');
  });
});

describe("a finding beside the customer's own preference: what is said before, asked, and said after (part 13b)", () => {
  const outside = { name: "TEST about a minute", standing: "stated", outside: true } as const;
  const here = { ...outside, outside: false } as const;

  it("the three choices carry the names they were given, and a finding is in conflict exactly where yes would be refused", () => {
    expect(CONFLICT_CHOICES).toEqual({ keep: "Keep my preference", use: "Use discovered style", customize: "Customize" });
    expect([inConflict({ usual: true, own: { blocksYes: true } }), inConflict({ usual: true, own: { blocksYes: false } }), inConflict({ usual: true, own: null }), inConflict({ usual: false, own: { blocksYes: true } })]).toEqual([true, false, false, false]);
    // Theirs already says what SOCIA found: agreement, nothing to choose. That is asked of that very preference
    // (the view's `agrees`), never worked out from which answers the brand would refuse.
    expect(inConflict({ usual: true, own: { blocksYes: true, agrees: true } })).toBe(false);
    expect(inConflict({ usual: true, own: { blocksYes: true, agrees: false } })).toBe(true);
    expect([ownAgrees({ agrees: true }), ownAgrees({ agrees: false }), ownAgrees({})]).toEqual([true, false, false]);
    expect(ownAgreesWords({ name: "TEST same" })).toBe('Your own preference ("TEST same") already says this, so there is nothing to answer.');
    expect(awaitsAnswer({ usual: true, answer: null, own: { blocksYes: true, blocksNo: true, agrees: true } })).toBe(false);
    // Both answers refused, by two different preferences of theirs, is not agreement: it waits for a choice.
    expect(awaitsAnswer({ usual: true, answer: null, own: { blocksYes: true, blocksNo: true, agrees: false } })).toBe(true);
    // A preference that agrees is not said to settle it while another of theirs also stands in the way.
    expect([ownAgrees({ agrees: true, also: { name: "TEST c", standing: "stated" } }), inConflict({ usual: true, own: { blocksYes: true, agrees: true, also: { name: "TEST c" } } })]).toEqual([false, true]);
    // Another of theirs in the way: what is said, and whether numbers of their own can still be set, depends on what the other is.
    expect(alsoWords({ name: "TEST a", also: { name: "TEST c", standing: "stated" } })).toBe('Another preference of yours ("TEST c") also gives a value for this, so nothing can take the place of just "TEST a". Remove one of them under Your preferences and you can choose here; until then you can keep yours.');
    expect(alsoWords({ name: "TEST a", also: { name: "TEST no", standing: "rejected" } })).toBe('Another preference of yours ("TEST no") says no to what SOCIA found, so that cannot take the place of "TEST a". You can keep yours or set your own numbers. To use what SOCIA found, remove "TEST no" under Your preferences first.');
    expect([canCustomize({ also: null }), canCustomize({}), canCustomize({ also: { standing: "rejected" } }), canCustomize({ also: { standing: "stated" } })]).toEqual([true, true, true, false]);
    // No count is said: there may be more than two.
    for (const standing of ["stated", "rejected"] as const) expect(alsoWords({ name: "TEST a", also: { name: "TEST c", standing } })).not.toMatch(/\bTwo\b|\btwo\b/);
    // Not "about this": theirs can stand at the same place and be about another thing there (a third's rhythm, where SOCIA found its cuts a minute).
    expect(conflictLead(outside)).toBe('A preference of your own ("TEST about a minute") stands where SOCIA found something in your videos, and the two cannot both be kept. Choose which stands.');
    expect(conflictLead(outside)).not.toMatch(/about this/);
    expect(conflictLead({ ...outside, standing: "rejected" })).toBe('You have said you do not want something that SOCIA found in your videos ("TEST about a minute"). Choose which stands.');
    // Not "you": the choice is the brand's, and another person on the team may have made it.
    expect(keptWords({ how: "kept" }, outside)).toBe('This brand\'s own preference ("TEST about a minute") was kept here. SOCIA asks again only if what it finds changes.');
    expect(keptWords({ how: "customized" }, outside)).toBe('This brand\'s own numbers were set here ("TEST about a minute"). SOCIA asks again only if what it finds changes.');
    for (const how of ["kept", "customized"] as const) expect(keptWords({ how }, outside)).not.toMatch(/\bYou\b|\byou\b/);
  });

  it("replacing a preference is asked first, naming it, and says what happens to it: staged where a cut reads it today, removed where it was made here", () => {
    expect(adoptDiscoveredAsk(outside, false)).toEqual({ title: 'Replace "TEST about a minute" with what SOCIA found?', body: '"TEST about a minute" stays in use on this brand\'s videos until you confirm your editing style. From then on what SOCIA found is used in its place. It is set aside, not deleted.', label: "Use discovered style", danger: false });
    expect(adoptDiscoveredAsk(outside, true).body).toBe('From the next cut on, what SOCIA found is used in place of "TEST about a minute", which is set aside, not deleted.');
    for (const confirmed of [false, true]) expect(adoptDiscoveredAsk(here, confirmed).body).toBe('"TEST about a minute" is removed from your editing style and what SOCIA found is kept in its place. Its history is kept.');
    expect(customizeAsk(outside, false, "18 to 28 seconds")).toEqual({ title: 'Replace "TEST about a minute" with 18 to 28 seconds?', body: '"TEST about a minute" stays in use on this brand\'s videos until you confirm your editing style. From then on your numbers are used in its place. It is set aside, not deleted.', label: "Save my numbers", danger: false });
    expect(customizeAsk(here, true, "18 to 28 seconds").body).toBe('"TEST about a minute" is removed from your editing style and your numbers are kept in its place. Its history is kept.');
    // A preference that says more than the one thing is replaced whole, and the question says what goes with it;
    // one limited to some videos is replaced by one for the whole brand, and the question says that too.
    const wide = { ...outside, rest: ["Cuts a minute: 5 to 8 cuts a minute", "Rhythm: slow"], scope: "only on TikTok" };
    expect(adoptDiscoveredAsk(wide, true).body).toBe('From the next cut on, what SOCIA found is used in place of "TEST about a minute", which is set aside, not deleted. It also says other things, and they go with it: Cuts a minute: 5 to 8 cuts a minute; Rhythm: slow. Yours is only on TikTok; what takes its place is for every video of this brand.');
    expect(customizeAsk({ ...here, rest: ["Rhythm: slow"] }, false, "18 to 28 seconds").body).toBe('"TEST about a minute" is removed from your editing style and your numbers are kept in its place. Its history is kept. It also says other things, and they go with it: Rhythm: slow.');
    for (const ask of [adoptDiscoveredAsk(outside, false), adoptDiscoveredAsk({ ...outside, rest: [], scope: "" }, true), customizeAsk(here, true, "1 to 2")]) expect(ask.body).not.toMatch(/other things|every video/);
    // Before confirmation nothing says a cut changes now; after it, nothing says "until you confirm".
    for (const ask of [adoptDiscoveredAsk(outside, false), customizeAsk(outside, false, "1 to 2")]) expect(ask.body).not.toMatch(/next cut/);
    for (const ask of [adoptDiscoveredAsk(outside, true), customizeAsk(outside, true, "1 to 2")]) expect(ask.body).not.toMatch(/until you confirm/);
  });

  it("what is said afterwards is true for each case, and never says a preference a cut reads today was removed", () => {
    expect(conflictSaved("keep", outside, false)).toBe("Kept. Your preference stays as it is, and nothing else changed.");
    expect(conflictSaved("use", outside, false)).toBe('Saved. "TEST about a minute" stays in use until you confirm your editing style; what SOCIA found then takes its place.');
    expect(conflictSaved("use", outside, true)).toBe('Saved. What SOCIA found is used from the next cut on, in place of "TEST about a minute".');
    expect(conflictSaved("use", here, false)).toBe('Saved. "TEST about a minute" was removed. What SOCIA found is used once you confirm your editing style.');
    expect(conflictSaved("use", here, true)).toBe('Saved. What SOCIA found is used from the next cut on, and "TEST about a minute" was removed.');
    expect(conflictSaved("customize", outside, false)).toBe('Saved. "TEST about a minute" stays in use until you confirm your editing style; your numbers then take its place.');
    expect(conflictSaved("customize", outside, true)).toBe('Saved. Your numbers are used from the next cut on, in place of "TEST about a minute".');
    expect(conflictSaved("customize", here, false)).toBe('Saved. "TEST about a minute" was removed. Your numbers are used once you confirm your editing style.');
    for (const what of ["use", "customize"] as const) for (const confirmed of [false, true]) {
      expect(conflictSaved(what, outside, confirmed)).not.toMatch(/removed|deleted/);
      expect(conflictSaved(what, outside, confirmed)).not.toMatch(/—|–|undefined/);
    }
  });
});
