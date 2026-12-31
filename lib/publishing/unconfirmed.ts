// Words for a post SOCIA can't tell the fate of. Shared by the Facebook adapter and the publisher's sweep.
// A post in this state is never sent again by itself: a second send could be a second post.

export const UNCONFIRMED_CODE = "unconfirmed";
export const UNCONFIRMED_MESSAGE = "Facebook did not confirm this post, so SOCIA can't tell whether it went out. Check your Page before posting it again.";
export const INTERRUPTED_MESSAGE = "SOCIA was interrupted while sending this to Facebook and can't tell whether it went out. Check your Page before posting it again.";
/** Nothing was sent, so this one is safe to try again. */
export const OUT_OF_TIME_CODE = "out_of_time";
export const OUT_OF_TIME_MESSAGE = "SOCIA ran out of time before sending this to Facebook. Nothing was posted.";
/** The Instagram-only publisher (./instagramDirect.ts): Instagram gave no usable answer about a post that may already be live. */
export const IG_UNCONFIRMED_MESSAGE = "Instagram didn't give SOCIA a clear answer about this post, so SOCIA can't tell whether it went out. Check your Instagram profile before posting it again.";
/** What that publisher answers when the media is still being processed. Every other in-flight answer means "not confirmed yet". */
export const IG_STILL_PROCESSING = "still processing";
/**
 * Shown after Publish now when the post is in flight for any reason other than processing. The publisher job reads it
 * again by itself where that job is set up; the sentence promises no time, because the job may be missing or held back.
 */
export const IG_NOT_CONFIRMED_YET = "Instagram hasn't confirmed this post yet. The calendar shows the result.";
