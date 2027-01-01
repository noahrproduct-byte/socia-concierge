import { CLIENT_PROOF as P, times } from "@/lib/clientProof";

const n = (v: number) => v.toLocaleString("en-US");

/** One client's real result beside an ask: views at sign-up, followers where accounts are connected. */
export default function ClientProof({ show }: { show: "views" | "followers" }) {
  const views = show === "views";
  const [before, after] = views ? [P.viewsBefore, P.viewsAfter] : [P.followersBefore, P.followersAfter];
  return (
    <p className="cproof">
      <b>{times(before, after)} the {show}</b>
      <span>{P.who} went from {views ? `averaging ${n(before)} views to ${n(after)}` : `${n(before)} followers to ${n(after)}`}. Results vary.</span>
    </p>
  );
}
