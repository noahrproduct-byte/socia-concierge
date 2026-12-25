"use client";

// Growth and experiments in SOCIA Manager, drawn from lib/growthEngine: whether the account's own posts do better than
// they did, which tests are collecting results, what the finished ones showed and what is worth testing next. A test
// without enough posts says how many it has; nothing here names a winner the numbers don't.
import Link from "next/link";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import type { ManagerData } from "@/lib/manager/overview";
import { followerLine, type Direction } from "@/lib/growthEngine/state";
import { LESSONS_KEPT } from "@/lib/growthEngine/lessons";
import { STANDING_LABEL, type Standing, type TestView } from "@/lib/growthEngine/tests";
import { fmtMultiplier } from "@/lib/multiplier";

type Growth = NonNullable<ManagerData["growth"]>;

const MOVE: Record<Direction, string> = { up: "Up", down: "Down", steady: "About the same", unclear: "Not clear" };
const MOVE_TONE: Record<Direction, string> = { up: "done", down: "ask", steady: "todo", unclear: "todo" };
const TONE: Record<Standing, string> = { collecting: "todo", behind: "todo", promising: "set", confirmed: "done", fading: "ask", inconclusive: "todo", unsuccessful: "off", unfinished: "off", recheck: "ask" };

/** Inside Results: the last four weeks against the four before. */
export function GrowthPart({ g }: { g: Growth }) {
  return (
    <div className="mg-growth">
      <h3>Are we growing?</h3>
      {g.followers && <p>{followerLine(g.followers)}</p>}
      {g.trends.length > 0 && (
        <ul>
          {g.trends.map((t) => (
            <li key={`${t.platform}:${t.number}`}><span>{t.line}</span><span className={`mg-status is-${MOVE_TONE[t.direction]}`}>{MOVE[t.direction]}</span></li>
          ))}
        </ul>
      )}
      {g.gap && <p>{g.gap}</p>}
      {g.limit && <p className="mg-source">{g.limit}</p>}
    </div>
  );
}

function Test({ t }: { t: TestView }) {
  return (
    <li className="mg-test">
      <div className="mg-test-head">
        <h3>{t.title}</h3>
        <span className={`mg-status is-${TONE[t.standing]}`}>{STANDING_LABEL[t.standing]}</span>
      </div>
      <p className="mg-next">{t.next || t.reading}</p>
      <details>
        <summary>Details</summary>
        <div className="mg-test-more">
      {(t.how || t.measure) && <p>{t.how && t.how.replace(/\.?\s*$/, ".")}{t.measure && ` Meant to be judged by ${t.measure.replace(/\.?\s*$/, ".")}`}</p>}
      {t.versions && (
        <dl className="mg-versions">
          {t.versions.map((v) => (
            <div key={v.label}>
              <dt>{v.label}{v.ahead && <span className="mg-status is-set">Ahead</span>}</dt>
              <dd>{v.does && <p>{v.does}</p>}<p className="mg-k">{v.typical ? `${v.typical} on a typical post, from ${v.measured} ${v.measured === 1 ? "post" : "posts"}` : "No number yet"}</p></dd>
            </div>
          ))}
        </dl>
      )}
      {t.same && <p>The same in each: {t.same.replace(/^\w/, (c) => c.toLowerCase())}</p>}
      {t.next && <p>{t.reading}</p>}
      {t.ended && <p className="mg-source">Ended {t.ended}</p>}
      {t.posts.length > 0 && (
        <>
          <p>{t.posts.length} test {t.posts.length === 1 ? "post" : "posts"}, {t.posted} out, {t.measured} measured</p>
          <ul>
            {t.posts.map((p, i) => (
              <li key={`${p.day}-${i}`}>
                <span>{p.version && <span className="mg-k">{p.version}: </span>}{p.url ? <a href={p.url} target="_blank" rel="noreferrer">{p.title}<ArrowUpRight size={12} aria-hidden /><span className="mg-visually-hidden"> (opens the post)</span></a> : p.title}</span>
                <span className="mg-k">{p.state === "waiting" ? "Not out yet" : p.number ? p.number : p.multiplier == null ? (p.note ? p.note[0].toUpperCase() + p.note.slice(1) : "No result yet") : `${fmtMultiplier(p.multiplier)} your usual${p.early ? " so far" : ""}`}</span>
              </li>
            ))}
          </ul>
        </>
      )}
        </div>
      </details>
    </li>
  );
}

export function ExperimentsPart({ g, connected, canEdit }: { g: ManagerData["growth"]; connected: boolean; canEdit: boolean }) {
  if (!g) return <section className="mg-part" aria-labelledby="mg-exp"><header className="mg-part-head"><h2 id="mg-exp">Experiments</h2></header><p>The experiments couldn&apos;t be read just now. Reload the page in a minute.</p></section>;
  const none = !g.active.length && !g.results.length && !g.unread, older = g.results.slice(LESSONS_KEPT);
  return (
    <>
      <section className="mg-part" aria-labelledby="mg-exp">
        <header className="mg-part-head">
          <h2 id="mg-exp">{none ? "Experiments" : "What we're testing"}</h2>
          {!none && <p>Each test post is compared with your own usual post. Instagram and Facebook count interactions: likes, comments, saves and shares. YouTube and TikTok count views. A test with versions compares them with each other instead, a week after each post. Other things change in the same weeks, so a result is a hint, not proof.</p>}
        </header>
        {g.active.length > 0 ? <ul className="mg-tests">{g.active.map((t) => <Test key={t.id} t={t} />)}</ul>
          : <p>{none ? "Nothing is being tested. Experiments are part of your strategy, and your weekly plan makes their test posts." : "No test is waiting for results."}</p>}
      </section>
      {(g.results.length > 0 || g.unread) && (
        <section className="mg-part" aria-labelledby="mg-exp-r">
          <header className="mg-part-head"><h2 id="mg-exp-r">What we&apos;ve learned</h2>{g.unread && <p>SOCIA couldn&apos;t read what your finished tests taught just now, so some may be missing. Nothing is lost. Reload the page in a minute.</p>}</header>
          {g.results.length > 0 && <ul className="mg-tests">{g.results.slice(0, LESSONS_KEPT).map((t) => <Test key={t.id} t={t} />)}</ul>}
          {older.length > 0 && (
            <details className="mg-older">
              <summary>{older.length} older {older.length === 1 ? "test" : "tests"}</summary>
              <ul className="mg-tests">{older.map((t) => <Test key={t.id} t={t} />)}</ul>
            </details>
          )}
        </section>
      )}
      {g.next && (
        <section className="mg-part" aria-labelledby="mg-exp-n">
          <header className="mg-part-head"><h2 id="mg-exp-n">Worth testing next</h2><p>Seen on other accounts. Not proven on yours.</p></header>
          <div className="mg-test"><h3>{g.next.title}</h3><p>{g.next.seen} {g.next.you}</p><p className="mg-next">{g.next.how}</p></div>
        </section>
      )}
      {connected ? <Link className="mg-more" href="/plan/strategy">{canEdit ? "Change the experiments in your strategy" : "See the experiments in your strategy"} <ArrowRight size={13} aria-hidden /></Link>
        : <Link className="mg-more" href="/settings#accounts">Connect an account <ArrowRight size={13} aria-hidden /></Link>}
    </>
  );
}
