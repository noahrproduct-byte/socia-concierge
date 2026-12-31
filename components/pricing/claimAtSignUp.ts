// The sign-up form's part in the first-visit offer: tell the server an account was just created here, while this
// browser still has the visitor's window (app/api/offer/signup). The server decides everything, and the person is
// told nothing either way: the plan step shows the offer when they have it. If the request is lost, the server
// still records it when it sees the account signed in with the cookie.
import { launchOffered } from "./visitOfferClock";

export function claimOfferAtSignUp(account: string): void {
  // While the launch offer runs there is no first-visit offer to record.
  if (launchOffered()) return;
  void fetch("/api/offer/signup", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ account }), keepalive: true }).catch(() => {});
}
