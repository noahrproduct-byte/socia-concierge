// One SOCIA client's result, as Noah gave it and confirmed
// it as one real client's (2027-01-01). The client is never
// given an invented name. Change a figure only to what the account's own
// insights show; the multiple is worked out from them.
export const CLIENT_PROOF = { who: "One SOCIA client", viewsBefore: 500, viewsAfter: 100_000, followersBefore: 100, followersAfter: 1_000 } as const;

export const times = (before: number, after: number): string => `${Math.floor(after / before).toLocaleString("en-US")}x`;
