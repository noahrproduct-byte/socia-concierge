import { CLIENT_PROOF as P, times } from "@/lib/clientProof";

const n = (v: number) => v.toLocaleString("en-US");

/** The client's followers beside the ask to connect an account. Their views are on sign-up (components/signup/SignupProof.tsx). */
export default function ClientProof() {
  return (
    <p className="cproof">
      <b>{times(P.followersBefore, P.followersAfter)} the followers</b>
      <span>{P.who} went from {n(P.followersBefore)} followers to {n(P.followersAfter)}. Results vary.</span>
    </p>
  );
}
