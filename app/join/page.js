"use client";
import { useState, useEffect } from "react";
import { supabase } from "../lib/supabase";
import logo from "../logo.png";
import { useAccount, SetupCard } from "../Account";

export default function Join() {
  const [session, setSession] = useState(null);
  const [ready, setReady] = useState(false);
  const [code, setCode] = useState("");
  const [fullName, setFullName] = useState("");
  const [classes, setClasses] = useState(null);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const { acc, reload } = useAccount(session);

  useEffect(() => {
    try { const c = new URLSearchParams(window.location.search).get("code"); if (c) setCode(c.toUpperCase().slice(0, 12)); } catch {}
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session); setReady(true);
      const m = data.session && data.session.user && data.session.user.user_metadata;
      if (m && (m.full_name || m.name)) setFullName(String(m.full_name || m.name).slice(0, 40));
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  const head = session ? { Authorization: "Bearer " + session.access_token, "Content-Type": "application/json" } : {};

  async function load() {
    try {
      const r = await fetch("/api/class", { headers: head });
      const d = await r.json();
      if (r.ok) setClasses(d.classes);
    } catch {}
  }
  useEffect(() => { if (session && acc && acc.setup) load(); }, [session, acc]);

  async function join() {
    setErr(""); setMsg(""); setBusy(true);
    try {
      const r = await fetch("/api/class", { method: "POST", headers: head, body: JSON.stringify({ code, name: fullName }) });
      const d = await r.json();
      if (!r.ok) setErr(d.error || "Could not join.");
      else { setMsg("You joined " + d.name + "."); setCode(""); load(); }
    } catch { setErr("Could not reach the server."); }
    setBusy(false);
  }
  async function leave(id) {
    setErr(""); setMsg("");
    try {
      await fetch("/api/class", { method: "DELETE", headers: head, body: JSON.stringify({ class_id: id }) });
      setMsg("You left the class.");
      load();
    } catch { setErr("Could not reach the server."); }
  }

  const brand = <a className="brand" href="/"><img src={logo.src} alt="" height={44} style={{ width: "auto", display: "block" }} /><span className="wordmark">Gyaan<i>Dost</i></span></a>;
  const topbar = <div className="topbar">{brand}<div className="who"><a className="linkbtn" href="/">Ask a doubt</a></div></div>;

  if (!ready) return <div className="shell"><p className="sub" style={{ paddingTop: 24 }}>Loading…</p></div>;
  if (!session) {
    return (
      <div className="shell">
        <div className="topbar">{brand}</div>
        <section className="hero bandhani"><div className="say"><h1>Join your class</h1><p>Sign in first. Then open your teacher's link again.</p></div></section>
        <a className="btn primary" href="/">Go to sign in</a>
      </div>
    );
  }
  if (!acc) return <div className="shell">{topbar}<p className="sub" style={{ paddingTop: 16 }}>Loading…</p></div>;
  if (!acc.setup) return <div className="shell">{topbar}<SetupCard session={session} onDone={reload} /></div>;

  return (
    <div className="shell">
      {topbar}
      <section className="hero bandhani">
        <div className="say">
          <h1>Join your class</h1>
          <p>Type your name and the code your teacher gave you.</p>
        </div>
      </section>

      <div className="panel">
        <label className="label" htmlFor="jn">Your full name</label>
        <input id="jn" className="field" value={fullName} onChange={e => setFullName(e.target.value.slice(0, 40))} placeholder="Example: Riya Patel" autoComplete="name" />
        <label className="label" htmlFor="jc" style={{ marginTop: 12 }}>Class code</label>
        <input id="jc" className="field" value={code} onChange={e => setCode(e.target.value.toUpperCase().slice(0, 12))} placeholder="Example: K7M2QX" autoCapitalize="characters" />
        <p className="why">Your teacher will be able to see your name, your progress (doubts asked, quiz scores, streak) and the doubts you type, from the day you join. They cannot see your photos or the answers. You can leave any time below.</p>
        <div className="actions"><button className="btn primary" onClick={join} disabled={busy || code.length < 4 || fullName.trim().length < 2}>{busy ? "Joining…" : "I agree, join class"}</button></div>
        {msg && <p className="note" role="status">{msg}</p>}
        {err && <p className="note err" role="alert">{err}</p>}
      </div>

      {classes && classes.length > 0 && (
        <div className="panel">
          <h2 className="ph">Your classes</h2>
          {classes.map(c => (
            <div className="crow" key={c.id}>
              <b>{c.name}</b>
              <button className="btn flat small" onClick={() => leave(c.id)}>Leave</button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
