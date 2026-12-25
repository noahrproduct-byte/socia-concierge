import { describe, it, expect } from "vitest";
import { contentStatus, nextAction, whenWords, STATUS_LABEL, isPhotoPost, type StatusPost } from "./contentStatus";
import { addTake, skipShot } from "./guidedCreation";

const C1 = "11111111-1111-4111-8111-111111111111";
const C2 = "22222222-2222-4222-8222-222222222222";
const C3 = "33333333-3333-4333-8333-333333333333";
const TZ = "America/Chicago";
// Monday 21 December 2026, 9:00 in Chicago.
const NOW = new Date("2026-12-21T15:00:00Z");
const line = (r: ReturnType<typeof contentStatus>, canApprove = true, format: string | null = "Reel") => nextAction(r, { now: NOW, timeZone: TZ, canApprove, format });

const shots = (n: number) => Array.from({ length: n }, () => ({}) as { takes?: ReturnType<typeof addTake> | null });
const post = (p: Partial<StatusPost>): StatusPost => ({ state: "draft", hasMedia: false, scheduledAt: null, ...p });

describe("the statuses, read from what is stored", () => {
  it("a filmed post with no footage needs footage, and says how many clips", () => {
    const r = contentStatus({ beats: shots(3) });
    expect(r.status).toBe("needs_footage");
    expect(r.shots).toEqual({ ready: 0, total: 3 });
    expect(STATUS_LABEL[r.status]).toBe("Needs footage");
    expect(line(r)).toBe("Upload your 3 clips to start creating this video.");
  });

  it("uploading a clip to a shot moves the count, and the line asks only for what is missing", () => {
    const beats = shots(3);
    beats[0] = { takes: addTake(null, C1) };
    const r = contentStatus({ beats });
    expect(r.status).toBe("needs_footage");
    expect(line(r)).toBe("Upload 2 more clips to finish your footage.");
    beats[1] = { takes: addTake(null, C2) };
    expect(line(contentStatus({ beats }))).toBe("Upload 1 more clip to finish your footage.");
  });

  it("every shot with a clip (or skipped, with at least one clip) is ready to create", () => {
    const beats = [{ takes: addTake(null, C1) }, { takes: addTake(null, C2) }, { takes: skipShot(null) }];
    const r = contentStatus({ beats });
    expect(r.status).toBe("ready_to_create");
    expect(line(r)).toBe("Your footage is ready. Let SOCIA create your video.");
  });

  it("all shots skipped is not ready: there is nothing to make a video from", () => {
    expect(contentStatus({ beats: [{ takes: skipShot(null) }, { takes: skipShot(null) }] }).status).toBe("needs_footage");
  });

  it("the person's own 'filmed' mark counts as footage ready", () => {
    expect(contentStatus({ beats: shots(2), made: { step: "filmed", at: "2026-12-20T10:00:00Z" } }).status).toBe("ready_to_create");
  });

  it("a post with no shot list asks for footage plainly", () => {
    const r = contentStatus({});
    expect(r.shots).toBeNull();
    expect(line(r)).toBe("Film this video, then upload your footage.");
  });

  it("photo posts say the photos go in when the post is built (shots take video only for now)", () => {
    expect(isPhotoPost("Carousel")).toBe(true);
    expect(line(contentStatus({ beats: shots(2) }), true, "Carousel")).toBe("Take the photos for this post, then add them when you build the post.");
  });

  it("animated and your-Claude posts need no footage", () => {
    const a = contentStatus({ animated: true, beats: shots(3) });
    expect(a.status).toBe("ready_to_create");
    expect(line(a)).toBe("Let SOCIA make this animated video.");
    const c = contentStatus({ maker: "claude" });
    expect(c.status).toBe("ready_to_create");
    expect(c.kind).toBe("claude");
  });

  it("a video project open in the editor is in creation, Build My Video's or Autopilot's", () => {
    const r = contentStatus({ built: { project: C3 }, beats: shots(1) });
    expect(r.status).toBe("in_creation");
    expect(line(r)).toBe("Your video is in the editor. Finish it and save it.");
    expect(contentStatus({ autopilot: { project: C3 } }).status).toBe("in_creation");
  });

  it("Autopilot's saved, scheduled and published drafts move on through the editor's post", () => {
    const ap = { autopilot: { project: C3 } };
    expect(contentStatus(ap, { buildPost: post({ hasMedia: true }) }).status).toBe("ready_for_approval");
    expect(contentStatus(ap, { buildPost: post({ state: "scheduled", hasMedia: true, scheduledAt: "2026-12-23T00:00:00Z" }) }).status).toBe("scheduled");
    expect(contentStatus(ap, { calendar: post({}), buildPost: post({ state: "published", hasMedia: true }) }).status).toBe("published");
  });

  it("the editor's saved draft with the video makes it ready for approval, with no plan link on the draft", () => {
    const r = contentStatus({ built: { project: C3 } }, { calendar: null, buildPost: post({ hasMedia: true }) });
    expect(r.status).toBe("ready_for_approval");
    expect(line(r)).toBe("Your video is ready for approval.");
  });

  it("a Calendar draft without its video (an approved idea) says nothing about the making", () => {
    expect(contentStatus({ beats: shots(2) }, { calendar: post({ hasMedia: false }) }).status).toBe("needs_footage");
  });

  it("a member sees 'waiting for approval' on a submitted video; an owner sees it is ready for approval", () => {
    const r = contentStatus({}, { calendar: post({ hasMedia: true, approval: "pending" }) });
    expect(r.status).toBe("ready_for_approval");
    expect(line(r, false)).toBe("Your video is waiting for approval.");
    expect(line(r, true)).toBe("Your video is ready for approval.");
  });

  it("sent back for changes (team approval or your-Claude review) is in creation again", () => {
    const a = contentStatus({}, { calendar: post({ hasMedia: true, approval: "changes_requested" }) });
    expect(a.status).toBe("in_creation");
    expect(line(a)).toBe("Changes were asked for. Update the video and send it again.");
    expect(contentStatus({ maker: "claude" }, { calendar: post({ hasMedia: true, review: "rejected" }) }).status).toBe("in_creation");
  });

  it("marked edited with no video on the Calendar says to build the post, even beside the idea's empty draft", () => {
    const edited = { made: { step: "edited" as const, at: "2026-12-20T10:00:00Z" } };
    const r = contentStatus(edited);
    expect(r.status).toBe("ready_for_approval");
    expect(line(r)).toBe("Your video is ready. Build the post and pick a day.");
    expect(line(contentStatus(edited, { calendar: post({ hasMedia: false }) }))).toBe("Your video is ready. Build the post and pick a day.");
  });

  it("a post stuck in publishing more than six hours after its time reads Not out yet, never Scheduled", () => {
    const stuck = { calendar: post({ state: "publishing", hasMedia: true, scheduledAt: "2026-12-20T09:00:00Z" }) };
    const r = contentStatus({}, stuck, NOW);
    expect(r.status).toBe("stuck");
    expect(STATUS_LABEL[r.status]).toBe("Not out yet");
    expect(line(r)).toBe("This post hasn't gone out yet. Check it on the Calendar.");
    // Going out now (inside six hours), or read without a clock: still scheduled.
    expect(contentStatus({}, { calendar: post({ state: "publishing", hasMedia: true, scheduledAt: "2026-12-21T13:00:00Z" }) }, NOW).status).toBe("scheduled");
    expect(contentStatus({}, stuck).status).toBe("scheduled");
    // Out is out: a published post is never stuck.
    expect(contentStatus({ posted: true }, stuck, NOW).status).toBe("published");
    // Out on Instagram (it has an Instagram id) while another platform is still sending: out, not stuck.
    expect(contentStatus({}, { calendar: post({ state: "publishing", hasMedia: true, scheduledAt: "2026-12-20T09:00:00Z", mediaId: "ig1" }) }, NOW).status).toBe("published");
  });

  it("scheduled says when, in the owner's zone", () => {
    const r = contentStatus({}, { calendar: post({ state: "scheduled", hasMedia: true, scheduledAt: "2026-12-23T00:00:00Z" }) });
    expect(r.status).toBe("scheduled");
    expect(line(r)).toBe("Your post is scheduled for tomorrow at 6:00 PM.");
  });

  it("the editor's own post going out counts, even when the plan's Calendar draft is still empty", () => {
    const r = contentStatus({ built: { project: C3 } }, { calendar: post({}), buildPost: post({ state: "published", hasMedia: true }) });
    expect(r.status).toBe("published");
  });

  it("published, posted outside SOCIA, skipped and failed", () => {
    expect(contentStatus({}, { calendar: post({ state: "published", hasMedia: true }) }).status).toBe("published");
    expect(contentStatus({ posted: { at: "2026-12-20T10:00:00Z" } }).status).toBe("published");
    expect(contentStatus({ decision: { status: "rejected" } }, { calendar: post({ state: "scheduled" }) }).status).toBe("skipped");
    const f = contentStatus({}, { calendar: post({ state: "failed", hasMedia: true }) });
    expect(f.status).toBe("failed");
    expect(STATUS_LABEL.failed).toBe("Didn't go out");
  });
});

describe("whenWords", () => {
  it("today, tomorrow, a weekday this week, then a date", () => {
    expect(whenWords("2026-12-21T23:00:00Z", NOW, TZ)).toBe("today at 5:00 PM");
    expect(whenWords("2026-12-22T23:00:00Z", NOW, TZ)).toBe("tomorrow at 5:00 PM");
    expect(whenWords("2026-12-25T23:00:00Z", NOW, TZ)).toBe("Friday at 5:00 PM");
    expect(whenWords("2026-12-30T23:00:00Z", NOW, TZ)).toBe("Wed, Dec 30 at 5:00 PM");
  });
});
