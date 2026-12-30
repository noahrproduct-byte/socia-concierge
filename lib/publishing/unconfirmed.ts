// Words for a post SOCIA can't tell the fate of. Shared by the Facebook adapter and the publisher's sweep.
// A post in this state is never sent again by itself: a second send could be a second post.

export const UNCONFIRMED_CODE = "unconfirmed";
export const UNCONFIRMED_MESSAGE = "Facebook did not confirm this post, so SOCIA can't tell whether it went out. Check your Page before posting it again.";
export const INTERRUPTED_MESSAGE = "SOCIA was interrupted while sending this to Facebook and can't tell whether it went out. Check your Page before posting it again.";
/** Nothing was sent, so this one is safe to try again. */
export const OUT_OF_TIME_CODE = "out_of_time";
export const OUT_OF_TIME_MESSAGE = "SOCIA ran out of time before sending this to Facebook. Nothing was posted.";
