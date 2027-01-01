// The numbers behind the proof card on /signup (components/signup/SignupProof.tsx). Pure.
import { CLIENT_PROOF as P } from "./clientProof";

/** One dot is the client's old average, so the lit dots are the real proportion. */
export const DOTS = Math.floor(P.viewsAfter / P.viewsBefore);
export const PER_ROW = 20;
export const COUNT_MS = 1300;

const STEP_MS = 34;
const diagonal = (i: number) => Math.floor(i / PER_ROW) + (i % PER_ROW);
const LAST = diagonal(DOTS - 1);

/** When a dot changes: a diagonal wave from the first dot, or back towards it. */
export const dotDelay = (i: number, back = false): number => (back ? LAST - diagonal(i) : diagonal(i)) * STEP_MS;

/** The figure at `t` (0 to 1) of the count: fast, then settling exactly on the end value. */
export const countAt = (from: number, to: number, t: number): number => Math.round(from + (to - from) * (1 - (1 - t) ** 3));
