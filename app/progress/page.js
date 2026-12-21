"use client";
import { useState, useEffect } from "react";
import { supabase } from "../lib/supabase";
import logo from "../logo.png";
import { useAccount, SetupCard, profileText } from "../Account";

export default function Progress() {
  const [session, setSession] = useState(null);
  const [ready, setReady] = useState(false);
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const { acc, reload } = useAccount(session);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); setReady(true); });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!session || !acc || !acc.setup) return;
    fetch("/api/progress", { headers: { Authorization: "Bearer " + session.access_token } })
      .then(r => r.json().then(d => ({ ok: r.ok, d })))
      .then(({ ok, d }) => { if (ok) setData(d); else setError(d.error || "Could not load your progress."); })
      .catch(() => setError("Could not reach the server."));
  }, [session, acc]);

  const brand = <a className="brand" href="/"><img src={logo.src} alt="" height={44} style={{ width: "auto", display: "block" }} /><span className="wordmark">Gyaan<i>Dost</i></span></a>;
  const topbar = <div className="topbar">{brand}<div className="who"><a className="linkbtn" href="/">Ask a doubt</a><a className="linkbtn" href="/study">Study</a></div></div>;

  if (!ready) return <div className="shell"><p className="sub" style={{ paddingTop: 24 }}>Loading…</p></div>;
  if (!session) {
    return (
      <div className="shell">
        <div className="topbar">{brand}</div>
        <section className="hero bandhani"><div className="say"><h1>My progress</h1><p>Please sign in first to see your progress.</p></div></section>
        <a className="btn primary" href="/">Go to sign in</a>
      </div>
    );
  }
  if (!acc) return <div className="shell">{topbar}<p className="sub" style={{ paddingTop: 16 }}>Loading…</p></div>;
  if (!acc.setup) return <div className="shell">{topbar}<SetupCard session={session} onDone={reload} /></div>;

  const max = data ? Math.max(1, ...data.week.map(w => w.n)) : 1;
  const weekTotal = data ? data.week.reduce((n, w) => n + w.n, 0) : 0;

  return (
    <div className="shell">
      {topbar}
      <section className="hero bandhani">
        <div className="say">
          <h1>My progress</h1>
          <p>See how you are doing and what to revise next.</p>
          <span className="pill">{profileText(acc)}</span>
        </div>
      </section>

      {error && <p className="note err" role="alert">{error}</p>}
      {!data && !error && <p className="sub">Loading your progress…</p>}

      {data && (
        <>
          <div className="stats">
            <div className="stat"><b>{data.streak}</b><span>day streak</span></div>
            <div className="stat"><b>{data.totals.doubts}</b><span>doubts solved</span></div>
            <div className="stat"><b>{data.totals.quizzes + data.totals.cards + data.totals.exams}</b><span>study sets made</span></div>
            <div className="stat"><b>{weekTotal}</b><span>this week</span></div>
          </div>

          <div className="panel tipbox"><b>Next step:</b> {data.tip}</div>

          <div className="panel">
            <h2 className="ph">Last 7 days</h2>
            <div className="bars" role="img" aria-label="Activity in the last 7 days">
              {data.week.map(w => (
                <div className="barcol" key={w.day}>
                  <span className="barn">{w.n || ""}</span>
                  <span className="bar" style={{ height: Math.max(4, Math.round((w.n / max) * 100)) + "%" }} />
                  <span className="barl">{w.label}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="panel">
            <h2 className="ph">By subject</h2>
            {data.subjects.length === 0 ? (
              <p className="sub">Nothing yet. Ask a doubt or make a quiz and it will show up here.</p>
            ) : (
              <div className="srows">
                {data.subjects.map(s => (
                  <div className="srow" key={s.subject}>
                    <div className="sname">{s.subject}</div>
                    <div className="smeta">{s.doubts} {s.doubts === 1 ? "doubt" : "doubts"} · {s.study} study {s.study === 1 ? "set" : "sets"}</div>
                    <div className="sscore">
                      {s.avg === null ? <span className="sub">No quiz yet</span> : (
                        <>
                          <span className={"meterbar " + (s.avg >= 75 ? "good" : s.avg >= 60 ? "ok" : "low")}><i style={{ width: s.avg + "%" }} /></span>
                          <b>{s.avg}%</b>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}
      <p className="footer"><a href="/pricing">Pricing</a> · <a href="/refund">Refunds</a> · <a href="/contact">Contact</a> · <a href="/privacy">Privacy</a> · <a href="/terms">Terms</a></p>
    </div>
  );
}
