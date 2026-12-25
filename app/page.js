"use client";
import { useState, useEffect, useRef } from "react";
import { supabase } from "./lib/supabase";
import logo from "./logo.png";
import { Mic, Install } from "./Extras";
import { Listen } from "./Listen";
import { track } from "./lib/track";
import { useAccount, ProfileForm, SetupCard, isComplete, readSaved, writeSaved, LOCK_NOTE, profileText } from "./Account";
import { priceFor, planKey, planLabel, shortLabel, subjectsFor, SUBJECT_COLORS, rupees } from "./lib/boards";

// Turn this to true after the payment setup is finished.
const PAYMENTS_ON = true;

const LANGS = [["Gujarati", "ગુજરાતી"], ["Hindi", "हिन्दी"], ["English", "English"]];
const FREE = 5;
const SYMBOLS = ["²","³","×","÷","√","π","½","^","(",")","=","≤","≥","°","→"];

function resizeImage(file) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const s = Math.min(1, 1280 / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * s);
      c.height = Math.round(img.height * s);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL("image/jpeg", 0.8));
    };
    img.onerror = () => reject(new Error("Could not read this image. Try a JPG or PNG photo."));
    img.src = url;
  });
}

function loadRazorpay() {
  return new Promise(resolve => {
    if (window.Razorpay) return resolve(true);
    const s = document.createElement("script");
    s.src = "https://checkout.razorpay.com/v1/checkout.js";
    s.onload = () => resolve(true);
    s.onerror = () => resolve(false);
    document.body.appendChild(s);
  });
}

function Mascot({ size = 44 }) {
  return <img src={logo.src} alt="" height={size} style={{ width: "auto", display: "block" }} />;
}

function CameraIcon() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.5" />
    </svg>
  );
}

function Answer({ text }) {
  const lines = text.split("\n").map(l => l.trim()).filter(Boolean);
  const last = lines.length - 1;
  return (
    <section className="answer" aria-live="polite">
      <header>Here is how to solve it</header>
      <div style={{ padding: "12px 16px 0" }}><Listen text={text} /></div>
      <p className="aiwarn">AI can sometimes be wrong. Please check important answers with your textbook or teacher.</p>
      <div className="body">
        {lines.map((l, i) => {
          const m = l.match(/^(\d+)[.)]\s+(.*)$/);
          if (m) return <div className="step" key={i}><span className="num">{m[1]}</span><p>{m[2]}</p></div>;
          if (/^(answer|ans\b|ઉત્તર|उत्तर)/i.test(l)) return <p className="final" key={i}>{l}</p>;
          if (i === last && lines.length > 2) return <p className="callout" key={i}>{l}</p>;
          return <p className="line" key={i}>{l}</p>;
        })}
      </div>
    </section>
  );
}

export default function Home() {
  const [session, setSession] = useState(null);
  const [ready, setReady] = useState(false);
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [sel, setSel] = useState({ board: "", cls: "", stream: "" });
  const [subject, setSubject] = useState("Maths");
  const [lang, setLang] = useState("Gujarati");
  const [q, setQ] = useState("");
  const [image, setImage] = useState("");
  const [answer, setAnswer] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(false);
  const [paying, setPaying] = useState(false);
  const [left, setLeft] = useState(null);
  const outRef = useRef(null);
  const taRef = useRef(null);
  const { acc, reload } = useAccount(session);

  const subjects = acc && acc.setup ? subjectsFor(acc.cls, acc.stream) : [];
  const key = acc && acc.setup ? planKey(acc.board, acc.cls, acc.stream) : "";
  const pro = !!(acc && acc.pro);
  const proKey = acc ? acc.proKey : null;
  const until = acc ? acc.until : null;

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); setReady(true); });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  useEffect(() => { const s = readSaved(); if (s) setSel(s); }, []);
  useEffect(() => { if (acc && acc.setup) setLeft(acc.left); }, [acc]);
  useEffect(() => { if (subjects.length && !subjects.includes(subject)) setSubject(subjects[0]); }, [acc]);

  useEffect(() => {
    if ((loading || answer) && outRef.current && window.innerWidth < 920) {
      outRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [loading, answer]);

  async function emailLogin() {
    setError("");
    if (!isComplete(sel)) return setError("Choose your board and class first.");
    if (!email.includes("@")) return setError("Enter your email address.");
    writeSaved(sel);
    const { error: e } = await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: window.location.origin } });
    if (e) setError(e.message); else setSent(true);
  }
  async function googleLogin() {
    setError("");
    if (!isComplete(sel)) return setError("Choose your board and class first.");
    writeSaved(sel);
    const { error: e } = await supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo: window.location.origin } });
    if (e) setError(e.message);
  }

  function insertSym(s) {
    const el = taRef.current;
    const start = el && el.selectionStart != null ? el.selectionStart : q.length;
    const end = el && el.selectionEnd != null ? el.selectionEnd : q.length;
    setQ(q.slice(0, start) + s + q.slice(end));
    setTimeout(() => {
      if (el) { el.focus(); el.setSelectionRange(start + s.length, start + s.length); }
    }, 0);
  }

  async function pickImage(e) {
    const f = e.target.files && e.target.files[0];
    if (!f) return;
    setError("");
    try { setImage(await resizeImage(f)); } catch (err) { setError(err.message); }
    e.target.value = "";
  }

  async function ask() {
    setError(""); setNotice(""); setAnswer("");
    if (!q.trim() && !image) return setError("Type your question or add a photo first.");
    setLoading(true);
    try {
      const r = await fetch("/api/ask", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + session.access_token }, body: JSON.stringify({ subject, lang, q, image }) });
      const d = await r.json();
      if (!r.ok) { if (r.status === 429) setLeft(0); throw new Error(d.error || "Something went wrong. Try again."); }
      setAnswer(d.answer); setLeft(d.left); track(session, { kind: "doubt", subject, q });
    } catch (e) { setError(e.message); }
    setLoading(false);
  }

  async function upgrade() {
    setError(""); setNotice(""); setPaying(true);
    try {
      const ok = await loadRazorpay();
      if (!ok) throw new Error("Could not load the payment window. Check your internet and try again.");
      const r = await fetch("/api/pay/create", { method: "POST", headers: { Authorization: "Bearer " + session.access_token } });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Could not start the payment.");
      const rzp = new window.Razorpay({
        key: d.keyId, amount: d.amount, currency: "INR", order_id: d.orderId,
        name: "GyaanDost", description: "Pro pass for " + planLabel(key) + ": 30 days, 300 doubts a day",
        prefill: { email: d.email }, theme: { color: "#20278f" },
        handler: async (resp) => {
          try {
            const v = await fetch("/api/pay/verify", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + session.access_token }, body: JSON.stringify(resp) });
            const vd = await v.json();
            if (!v.ok) throw new Error(vd.error || "Payment check failed.");
            setNotice("Payment received. Your Pro pass is active.");
            await reload();
          } catch (e) {
            setError(e.message + " If money was deducted, contact us with this payment ID: " + resp.razorpay_payment_id);
          }
          setPaying(false);
        },
        modal: { ondismiss: () => setPaying(false) },
      });
      rzp.open();
    } catch (e) { setError(e.message); setPaying(false); }
  }

  const footer = <p className="footer"><a href="/pricing">Pricing</a> · <a href="/refund">Refunds</a> · <a href="/contact">Contact</a> · <a href="/privacy">Privacy</a> · <a href="/terms">Terms</a> · <a href="/join">Join a class</a><Install /></p>;

  if (!ready) return <div className="shell"><p className="sub" style={{ paddingTop: 24 }}>Loading…</p></div>;

  if (!session) {
    const complete = isComplete(sel);
    return (
      <div className="shell">
        <div className="topbar">
          <span className="brand"><Mascot /><span className="wordmark">Gyaan<i>Dost</i></span></span>
        </div>
        <div className="login">
          <section className="hero bandhani">
            <div className="say">
              <h1>Stuck on a school question? Ask your Dost.</h1>
              <p className="tag">Har Doubt Ka Dost</p>
              <p>Step-by-step help for Class 8 to 12, in Gujarati, Hindi or English.</p>
              <ul className="perks">
                <li>Type it, or snap a photo of the question</li>
                <li>Answers in simple words, with an exam tip</li>
                <li>{FREE} free doubts every day</li>
              </ul>
            </div>
          </section>
          <section className="panel">
            <h2 style={{ fontFamily: "var(--display)", fontWeight: 800, fontSize: "1.5rem", margin: "0 0 12px" }}>1. Tell us your class</h2>
            <ProfileForm value={sel} onChange={setSel} />
            <p className="lockhint">{LOCK_NOTE}</p>
            <h2 style={{ fontFamily: "var(--display)", fontWeight: 800, fontSize: "1.5rem", margin: "20px 0 12px" }}>2. Sign in</h2>
            {!complete ? (
              <p className="sub">Choose your board{sel.cls && Number(sel.cls) >= 11 ? ", class and stream" : " and class"} above to continue.</p>
            ) : sent ? (
              <p>We sent a login link to <b>{email}</b>. Open it on this device to continue. Check Spam if you do not see it.</p>
            ) : (
              <>
                <button className="btn google" onClick={googleLogin}>Continue with Google</button>
                <div className="or">or use your email</div>
                <div className="group">
                  <input className="field" aria-label="Email" type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="you@example.com" />
                </div>
                <button className="btn primary" style={{ width: "100%" }} onClick={emailLogin}>Send login link</button>
              </>
            )}
            {error && <p className="note err" role="alert">{error}</p>}
          </section>
        </div>
        {footer}
      </div>
    );
  }

  const raw = (session.user.user_metadata && (session.user.user_metadata.full_name || session.user.user_metadata.name)) || session.user.email.split("@")[0];
  const first = raw.split(/[ ._]/)[0];
  const name = first.charAt(0).toUpperCase() + first.slice(1);

  const topbar = (
    <div className="topbar">
      <span className="brand"><Mascot /><span className="wordmark">Gyaan<i>Dost</i></span></span>
      <div className="who">
        {acc && acc.setup && <a className="linkbtn" href="/study">Study</a>}
        {acc && acc.setup && <a className="linkbtn" href="/progress">Progress</a>}
        {proKey && <span className="badge">Pro · {shortLabel(proKey)}</span>}
        <span className="avatar" aria-hidden="true">{name.charAt(0)}</span>
        <button className="linkbtn" onClick={() => supabase.auth.signOut()}>Sign out</button>
      </div>
    </div>
  );

  if (!acc) return <div className="shell">{topbar}<p className="sub" style={{ paddingTop: 16 }}>Loading…</p></div>;

  if (!acc.setup) {
    return (
      <div className="shell">
        {topbar}
        <SetupCard session={session} onDone={reload} />
        {footer}
      </div>
    );
  }

  const price = rupees(priceFor(acc.board, acc.cls, acc.stream));

  return (
    <div className="shell">
      {topbar}

      <section className="hero bandhani">
        <div className="say">
          <h1>Hello Friend, how can I help you?</h1>
          <span className="pill">{profileText(acc)}</span>
        </div>
      </section>

      <div className="grid">
        <section className="panel">
          <div className="group">
            <span className="label" id="sb">Subject</span>
            <div className="chips" role="group" aria-labelledby="sb">
              {subjects.map((s, i) => <button key={s} className="chip" aria-pressed={subject === s} onClick={() => setSubject(s)} style={{ "--c": SUBJECT_COLORS[i % SUBJECT_COLORS.length] }}>{s}</button>)}
            </div>
          </div>
          <div className="group">
            <span className="label" id="ln">Answer in</span>
            <div className="seg" role="group" aria-labelledby="ln">
              {LANGS.map(([v, t]) => <button key={v} aria-pressed={lang === v} onClick={() => setLang(v)}>{t}</button>)}
            </div>
          </div>
          <div className="group" style={{ marginBottom: 0 }}>
            <label className="label" htmlFor="q">Your doubt</label>
            <textarea id="q" ref={taRef} className="ask" value={q} onChange={e => setQ(e.target.value)} placeholder="Type your question here, or add a photo of it" />
            <div className="symbols" role="group" aria-label="Maths symbols">
              {SYMBOLS.map(s => <button key={s} type="button" className="sym" onClick={() => insertSym(s)}>{s}</button>)}
            </div>
          </div>

          <div className="actions">
            <Mic lang={lang} onText={t => setQ(v => (v ? v + " " : "") + t)} />
            <label className="btn" style={{ cursor: "pointer" }}>
              <CameraIcon /> Add photo
              <input type="file" accept="image/*" onChange={pickImage} style={{ display: "none" }} />
            </label>
            {image && (
              <span className="thumb">
                <img src={image} alt="Your question" />
                <button className="linkbtn" onClick={() => setImage("")}>Remove</button>
              </span>
            )}
          </div>
          <div className="actions">
            <button className="btn primary" onClick={ask} disabled={loading}>{loading ? "Solving…" : "Solve my doubt"}</button>
          </div>
          <a className="papercard" href="/many"><b>Many questions?</b><span>Type a list or add up to 5 photos. Get every answer, one below the other.</span></a>
          <a className="papercard" href="/paper"><b>Have a full exam paper?</b><span>Add photos of every page and get all the answers at once.</span></a>

          <div className="meter">
            {pro ? (
              <span>Pro pass active until {new Date(until).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}</span>
            ) : left === null ? (
              <span>{FREE} free doubts every day</span>
            ) : (
              <>
                <span className="pips" aria-hidden="true">{Array.from({ length: FREE }, (_, i) => <i key={i} className={i < left ? "on" : ""} />)}</span>
                <span>{left} of {FREE} free {left === 1 ? "doubt" : "doubts"} left today</span>
              </>
            )}
          </div>

          {PAYMENTS_ON && (
            <div className="upgrade">
              <span><b>Need more doubts?</b><br />Pro for {planLabel(key)}: 300 a day for 30 days.{proKey && proKey !== key && <><br /><small>Your current Pro pass is for {planLabel(proKey)}. A pass for {planLabel(key)} replaces it.</small></>}</span>
              <button className="btn flat" onClick={upgrade} disabled={paying}>{paying ? "Opening…" : pro ? "Add 30 days: ₹" + price : "Get Pro: ₹" + price}</button>
            </div>
          )}

          {notice && <p className="note ok" role="status">{notice}</p>}
          {error && <p className="note err" role="alert">{error}</p>}
        </section>

        <div ref={outRef} style={{ scrollMarginTop: 12 }}>
          {loading ? (
            <div className="panel working"><span className="bounce" aria-hidden="true"><i /><i /><i /></span>Working it out, step by step…</div>
          ) : answer ? (
            <Answer text={answer} />
          ) : (
            <div className="empty">
              <Mascot size={56} />
              <h2>Your answer will show up here</h2>
              <ol>
                <li><span className="num">1</span>Choose your subject</li>
                <li><span className="num">2</span>Type the question or add a photo</li>
                <li><span className="num">3</span>Press Solve my doubt</li>
              </ol>
              <p className="lockhint">Wrong class or board? <a href="/contact">Contact us</a> and we will change it.</p>
            </div>
          )}
        </div>
      </div>
      {footer}
    </div>
  );
}
