// The road to 100: SOCIA launches when 100 people are on the waitlist, and the
// first 100 get a 25% launch discount. Pure and client-safe: the page, the
// emails and the server all read these.

/** How many people the launch waits for, and how many get the discount. */
export const LAUNCH_GOAL = 100;
/** The supporters' discount. The Stripe coupon behind it must say the same (lib/waitlist/discount.ts checks). */
export const SUPPORTER_PERCENT_OFF = 25;

/** #068: the number as it is shown everywhere. */
export const formatNumber = (position: number): string => `#${String(position).padStart(3, "0")}`;

/** Whether this number is one of the first 100. */
export const isSupporter = (position: number | null | undefined): boolean =>
  typeof position === "number" && Number.isInteger(position) && position >= 1 && position <= LAUNCH_GOAL;

export type Progress = { claimed: number; left: number; percent: number; reached: boolean };

/** Where the list stands, from the real number of people on it. */
export function progressOf(total: number): Progress {
  const n = Math.max(0, Math.floor(total));
  const claimed = Math.min(n, LAUNCH_GOAL);
  return { claimed, left: LAUNCH_GOAL - claimed, percent: Math.round((claimed / LAUNCH_GOAL) * 1000) / 10, reached: n >= LAUNCH_GOAL };
}

/** "Only 33 early-access spots remaining." with the plural right. */
export const spotsLeftText = (left: number): string =>
  left === 1 ? "Only 1 early-access spot remaining." : `Only ${left} early-access spots remaining.`;
