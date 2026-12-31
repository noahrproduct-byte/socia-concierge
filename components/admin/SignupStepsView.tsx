// The admin sign-ups page's body (app/(app)/admin/signups), drawn from lib/signupSteps.ts.
import { Card, CardHeader, CardSource, CardGrid, Empty, KpiStrip, KpiCell, TableWrap, Unavailable } from "@/components/system";
import { biggestStop, type Count, type SignupSteps } from "@/lib/signupSteps";

const num = (n: number) => n.toLocaleString("en-US");
const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
const SHOWN = 100;
/** Under this many accounts, one person moves every share by several points. */
const FEW = 30;

export default function SignupStepsView({ s }: { s: SignupSteps }) {
  const share = (n: number) => `${Math.round((n / s.total) * 100)}%`;
  const kpi = (label: string, c: Count, note?: string) => (
    <KpiCell label={label} value={c ? num(c.n) : null} reason="This couldn't be read." note={c && s.total ? `${share(c.n)} of sign-ups${note ? `. ${note}` : ""}` : undefined} />
  );
  const row = (label: string, c: Count) => (
    <tr>
      <td>{label}</td>
      {c ? <><td className="num">{num(c.n)}</td><td className="num">{c.stopped == null ? "Unknown" : num(c.stopped)}</td></> : <td className="num" colSpan={2}>Unknown</td>}
    </tr>
  );
  const most = biggestStop(s);
  const whose = s.joinedKnown ? "SOCIA's admins or to people who only joined someone else's brand" : "SOCIA's admins";
  const out = `${s.joinedKnown ? "" : " Something couldn't be read, so people who only joined someone else's brand are counted here too."}${s.leftOut ? ` Left out: ${num(s.leftOut)} ${s.leftOut === 1 ? "account" : "accounts"} belonging to ${whose}.` : ""}`;

  if (s.total === 0) return <Card><Empty>No sign-ups in this period.{out}</Empty></Card>;

  return (
    <>
      <KpiStrip cols={4}>
        <KpiCell label="Signed up" value={num(s.total)} />
        {kpi("Has an account connected", s.connected)}
        {kpi("Finished setup", s.finished)}
        {kpi("Has a paid plan", s.paid, s.trials ? `${num(s.trials)} in a free trial` : undefined)}
      </KpiStrip>

      <CardGrid cols={2} style={{ marginTop: "var(--sp-5)" }}>
        <Card>
          <CardHeader title="Where people stop" />
          {most && <p>The biggest stop is before {most.step}: {num(most.stopped)} {most.stopped === 1 ? "person" : "people"}.</p>}
          <TableWrap>
            <table className="s-table">
              <thead><tr><th scope="col">Step</th><th scope="col" className="num">Did it</th><th scope="col" className="num">Stopped</th></tr></thead>
              <tbody>
                {row("Signed in", s.signedIn)}
                {row("Has an account connected", s.connected)}
                {row("Finished setup", s.finished)}
                {row("Got a Content Plan", s.planned)}
              </tbody>
            </table>
          </TableWrap>
          <CardSource>Stopped: got this far, but didn&apos;t do this step. People who skip connecting and carry on are not counted as stopped. A Content Plan can come before setup ends.{s.total < FEW ? ` With ${num(s.total)} ${s.total === 1 ? "sign-up" : "sign-ups"}, one person changes these a lot.` : ""}</CardSource>
        </Card>

        <Card>
          <CardHeader title="Paying" />
          <TableWrap>
            <table className="s-table">
              <tbody>
                <tr><td>Opened checkout</td><td className="num">{s.checkout ? num(s.checkout.n) : "Unknown"}</td></tr>
                <tr><td>Opened checkout, no paid plan now</td><td className="num">{s.paid?.stopped == null ? "Unknown" : num(s.paid.stopped)}</td></tr>
                <tr><td>Has a paid plan now</td><td className="num">{s.paid ? num(s.paid.n) : "Unknown"}</td></tr>
              </tbody>
            </table>
          </TableWrap>
          <CardSource>Counted apart from setup, because plans are offered before setup ends. A paid plan includes free trials; people who cancelled are not in it. Checkouts are known since October 3, 2026.</CardSource>
        </Card>
      </CardGrid>

      <CardGrid cols={2} style={{ marginTop: "var(--sp-5)" }}>
        <Card>
          <CardHeader title="Setup not finished" />
          {s.waiting == null ? <Unavailable reason="Setup progress couldn't be read." /> : s.waiting.length === 0 ? <p>Everyone who signed in finished setup.</p> : (
            <TableWrap>
              <table className="s-table">
                <thead><tr><th scope="col">Waiting on this screen</th><th scope="col" className="num">People</th></tr></thead>
                <tbody>{s.waiting.map((w) => <tr key={w.step}><td>{w.label}</td><td className="num">{num(w.n)}</td></tr>)}</tbody>
              </table>
            </TableWrap>
          )}
          <CardSource>People who signed in but saved nothing are on Connect. People who never signed in are not here.</CardSource>
        </Card>

        <Card>
          <CardHeader title="Before sign-up" />
          <p>SOCIA doesn&apos;t keep homepage visits. Open Analytics in Vercel, set the same period, and compare visitors on the homepage and on /signup with the {num(s.total)} who signed up here.</p>
        </Card>
      </CardGrid>

      <Card style={{ marginTop: "var(--sp-5)" }}>
        <CardHeader title="People, newest first" />
        <TableWrap>
          <table className="s-table">
            <thead><tr><th scope="col">Person</th><th scope="col">Furthest step</th></tr></thead>
            <tbody>
              {s.people.slice(0, SHOWN).map((p) => (
                <tr key={p.id}><td style={{ overflowWrap: "anywhere" }}>{p.email ?? "No email on the account"}<span className="sub">Signed up {day(p.createdAt)}</span></td><td>{p.got ?? "Unknown"}</td></tr>
              ))}
            </tbody>
          </table>
        </TableWrap>
        <CardSource>{s.people.length > SHOWN ? `Showing the newest ${SHOWN} of ${num(s.people.length)}. ` : ""}Deleted accounts are not counted.{out}</CardSource>
      </Card>
    </>
  );
}
