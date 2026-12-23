"use client";
import { useState, useEffect } from "react";
import { supabase } from "../lib/supabase";
import logo from "../logo.png";
import { profileText } from "../Account";

function ago(iso) {
  if (!iso) return "No activity yet";
  const d = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
  if (d <= 0) return "Today";
  if (d === 1) return "Yesterday";
  return d + " days ago";
}

export default function Teacher() {
  const [session, setSession] = useState(null);
  const [ready, setReady] = useState(false);
  const [classes, setClasses] = useState(null);
  const [denied, setDenied] = useState(false);
  const [sel, setSel] = useState("");
  const [detail, setDetail] = useState(null);
  const [open, setOpen] = useState({});
  const [name, setName] = useState("");
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); setReady(true); });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  const head = session ? { Authorization: "Bearer " + session.access_token, "Content-Type": "application/json" } : {};

  async function loadClasses() {
    try {
      const r = await fetch("/api/teacher", { headers: head });
      const d = await r.json();
      if (r.status === 403) setDenied(true);
      else if (r.ok) setClasses(d.classes);
      else setErr(d.error || "Could not load.");
    } catch { setErr("Could not reach the server."); }
  }
  async function loadDetail(id) {
    setLoading(true); setDetail(null); setErr("");
    try {
      const r = await fetch("/api/teacher?class=" + encodeURIComponent(id), { headers: head });
      const d = await r.json();
      if (r.ok) setDetail(d); else setErr(d.error || "Could not load the class.");
    } catch { setErr("Could not reach the server."); }
    setLoading(false);
  }
  useEffect(() => { if (session) loadClasses(); }, [session]);

  async function post(body) {
    const r = await fetch("/api/teacher", { method: "POST", headers: head, body: JSON.stringify(body) });
    return { ok: r.ok, d: await r.json() };
  }
  async function create() {
    setErr(""); setMsg("");
    const { ok, d } = await post({ action: "create", name });
    if (!ok) return setErr(d.error || "Could not make the class.");
    setName(""); setMsg("Class made. Share the code with your students.");
    loadClasses();
  }
  async function del(id) {
    if (!window.confirm("Delete this class? Students stay on GyaanDost but leave the class.")) return;
    await post({ action: "delete", class_id: id });
    if (sel === id) { setSel(""); setDetail(null); }
    loadClasses();
  }
  async function removeStudent(uid) {
    if (!window.confirm("Remove this student from the class?")) return;
    await post({ action: "remove", class_id: sel, user_id: uid });
    loadDetail(sel);
    loadClasses();
  }
  function copy(text) {
    try { navigator.clipboard.writeText(text); setMsg("Copied. Now paste it in your WhatsApp group."); } catch { setMsg(text); }
  }

  const brand = <a className="brand" href="/"><img src={logo.src} alt="" height={44} style={{ width: "auto", display: "block" }} /><span className="wordmark">Gyaan<i>Dost</i></span></a>;
  const topbar = <div className="topbar">{brand}<div className="who"><a className="linkbtn" href="/">Back to app</a></div></div>;

  if (!ready) return <div className="shell"><p className="sub" style={{ paddingTop: 24 }}>Loading…</p></div>;
  if (!session) {
    return (
      <div className="shell">
        <div className="topbar">{brand}</div>
        <section className="hero bandhani"><div className="say"><h1>Teacher dashboard</h1><p>Please sign in first.</p></div></section>
        <a className="btn primary" href="/">Go to sign in</a>
      </div>
    );
  }
  if (denied) {
    return (
      <div className="shell">
        {topbar}
        <section className="hero bandhani"><div className="say"><h1>Teacher dashboard</h1><p>This page is for teachers. To get access, email nehal1041@gmail.com from the account you signed in with.</p></div></section>
      </div>
    );
  }

  const link = c => "https://gyaandost.in/join?code=" + c.code;
  const s = detail && detail.summary;

  return (
    <div className="shell">
      {topbar}
      <section className="hero bandhani">
        <div className="say">
          <h1>Teacher dashboard</h1>
          <p>Make a class, share the code, and see how your students are doing.</p>
        </div>
      </section>

      {err && <p className="note err" role="alert">{err}</p>}
      {msg && <p className="note" role="status">{msg}</p>}

      <div className="panel">
        <h2 className="ph">Your classes</h2>
        {classes === null && <p className="sub">Loading…</p>}
        {classes && classes.length === 0 && <p className="sub">You have no class yet. Make one below.</p>}
        {classes && classes.map(c => (
          <div className={"classcard" + (sel === c.id ? " on" : "")} key={c.id}>
            <div>
              <b>{c.name}</b>
              <div className="sub">{c.members} {c.members === 1 ? "student" : "students"}</div>
            </div>
            <div className="tcode" aria-label="Class code">{c.code}</div>
            <div className="cbtns">
              <button className="btn primary small" onClick={() => { setSel(c.id); loadDetail(c.id); }}>Open</button>
              <button className="btn flat small" onClick={() => copy(link(c))}>Copy invite link</button>
              <button className="btn flat small" onClick={() => del(c.id)}>Delete</button>
            </div>
          </div>
        ))}
        <div className="group" style={{ marginTop: 14 }}>
          <label className="label" htmlFor="cn">Make a new class</label>
          <input id="cn" className="field" value={name} onChange={e => setName(e.target.value.slice(0, 40))} placeholder="Example: Class 10 Maths Batch A" />
        </div>
        <div className="actions"><button className="btn primary" onClick={create} disabled={name.trim().length < 2}>Make class</button></div>
      </div>

      {loading && <p className="sub">Loading class…</p>}

      {detail && (
        <>
          <h2 className="ph" style={{ marginTop: 18 }}>{detail.cls.name}</h2>
          <div className="stats">
            <div className="stat"><b>{s.students}</b><span>students</span></div>
            <div className="stat"><b>{s.activeWeek}</b><span>active this week</span></div>
            <div className="stat"><b>{s.doubts}</b><span>doubts (30 days)</span></div>
            <div className="stat"><b>{s.avg === null ? "-" : s.avg + "%"}</b><span>quiz average</span></div>
          </div>
          {s.topWeak && <div className="panel tipbox"><b>Class tip:</b> Several students are weak in {s.topWeak}. Consider revising it in class.</div>}

          <div className="panel">
            <h2 className="ph">Students</h2>
            {detail.students.length === 0 && <p className="sub">No student has joined yet. Share the code {detail.cls.code} or the invite link.</p>}
            {detail.students.map(st => (
              <div className="trow" key={st.id}>
                <div className="thead">
                  <div>
                    <b>{st.name || st.email}</b>
                    {st.name && <div className="sub">{st.email}</div>}
                    <div className="sub">{st.board && st.cls ? profileText({ setup: true, board: st.board, cls: st.cls, stream: st.stream }) : "Profile not set"}</div>
                  </div>
                  <span className={"tstate" + (st.last && Date.now() - new Date(st.last).getTime() < 7 * 86400000 ? " ok" : "")}>{ago(st.last)}</span>
                </div>
                <div className="tmini">
                  <span><b>{st.doubts}</b> doubts</span>
                  <span><b>{st.study}</b> study sets</span>
                  <span><b>{st.avg === null ? "-" : st.avg + "%"}</b> quiz avg</span>
                  <span><b>{st.streak}</b> day streak</span>
                </div>
                {st.weak && <p className="tweak">Needs help in {st.weak}</p>}
                <div className="cbtns">
                  <button className="btn flat small" onClick={() => setOpen({ ...open, [st.id]: !open[st.id] })}>{open[st.id] ? "Hide doubts" : "Show doubts (" + st.doubtList.length + ")"}</button>
                  <button className="btn flat small" onClick={() => removeStudent(st.id)}>Remove</button>
                </div>
                {open[st.id] && (
                  <div className="dq">
                    {st.doubtList.length === 0 && <p className="sub">No doubts since joining.</p>}
                    {st.doubtList.map((d, i) => (
                      <p key={i}><b>{d.subject}</b> · {new Date(d.at).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}<br />{d.question}</p>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
