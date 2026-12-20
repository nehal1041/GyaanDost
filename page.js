"use client";
import { useState, useEffect } from "react";
import { supabase } from "../lib/supabase";

const SUBJECTS = ["Maths", "Science", "Social Science", "English", "Gujarati", "Hindi", "Physics", "Chemistry", "Biology", "Accountancy", "Economics"];
const LANGS = ["Gujarati", "Hindi", "English"];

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

export default function Home() {
  const [session, setSession] = useState(null);
  const [ready, setReady] = useState(false);
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [cls, setCls] = useState("10");
  const [subject, setSubject] = useState("Maths");
  const [lang, setLang] = useState("Gujarati");
  const [q, setQ] = useState("");
  const [image, setImage] = useState("");
  const [answer, setAnswer] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [left, setLeft] = useState(null);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); setReady(true); });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  async function emailLogin() {
    setError("");
    if (!email.includes("@")) return setError("Enter your email address.");
    const { error: e } = await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: window.location.origin } });
    if (e) setError(e.message); else setSent(true);
  }
  async function googleLogin() {
    setError("");
    const { error: e } = await supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo: window.location.origin } });
    if (e) setError(e.message);
  }

  async function pickImage(e) {
    const f = e.target.files && e.target.files[0];
    if (!f) return;
    setError("");
    try { setImage(await resizeImage(f)); } catch (err) { setError(err.message); }
    e.target.value = "";
  }

  async function ask() {
    setError(""); setAnswer("");
    if (!q.trim() && !image) return setError("Type your question or add a photo first.");
    setLoading(true);
    try {
      const r = await fetch("/api/ask", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + session.access_token }, body: JSON.stringify({ cls, subject, lang, q, image }) });
      const d = await r.json();
      if (!r.ok) { if (r.status === 429) setLeft(0); throw new Error(d.error || "Something went wrong. Try again."); }
      setAnswer(d.answer); setLeft(d.left);
    } catch (e) { setError(e.message); }
    setLoading(false);
  }

  if (!ready) return <main><p className="sub">Loading…</p></main>;

  if (!session) {
    return (
      <main>
        <h1><span>GyaanDost</span></h1>
        <p className="sub">Sign in to solve your school doubts. 5 free doubts every day.</p>
        {sent ? (
          <p>We sent a login link to <b>{email}</b>. Open it on this device to continue. Check Spam if you don't see it.</p>
        ) : (
          <>
            <button onClick={googleLogin}>Continue with Google</button>
            <p className="sub">or use your email</p>
            <div className="row">
              <input aria-label="Email" type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="you@example.com" style={{ font: "inherit", padding: "2px 10px", border: "1.5px solid var(--ink)", borderRadius: 6, background: "var(--card)", color: "inherit", minWidth: 240 }} />
              <button onClick={emailLogin}>Send login link</button>
            </div>
          </>
        )}
        {error && <p className="err" role="alert">{error}</p>}
      </main>
    );
  }

  return (
    <main>
      <h1><span>GyaanDost</span></h1>
      <p className="sub">{session.user.email} · <a href="#" onClick={e => { e.preventDefault(); supabase.auth.signOut(); }}>Sign out</a></p>
      <div className="row">
        <select aria-label="Class" value={cls} onChange={e => setCls(e.target.value)}>{[8,9,10,11,12].map(c => <option key={c} value={c}>Class {c}</option>)}</select>
        <select aria-label="Subject" value={subject} onChange={e => setSubject(e.target.value)}>{SUBJECTS.map(s => <option key={s}>{s}</option>)}</select>
        <select aria-label="Answer language" value={lang} onChange={e => setLang(e.target.value)}>{LANGS.map(l => <option key={l}>{l}</option>)}</select>
      </div>
      <textarea aria-label="Your doubt" value={q} onChange={e => setQ(e.target.value)} placeholder="Write your question here, or add a photo of it" />
      <div className="row" style={{ marginTop: 12, alignItems: "center" }}>
        <label style={{ padding: "4px 16px", border: "1.5px solid var(--ink)", borderRadius: 6, background: "var(--card)", cursor: "pointer", fontWeight: 600 }}>
          Add photo
          <input type="file" accept="image/*" onChange={pickImage} style={{ display: "none" }} />
        </label>
        {image && (
          <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
            <img src={image} alt="Your question" style={{ height: 56, borderRadius: 4, border: "1px solid var(--ink)" }} />
            <button type="button" onClick={() => setImage("")} style={{ background: "var(--card)" }}>Remove</button>
          </span>
        )}
      </div>
      <div className="row" style={{ alignItems: "center" }}>
        <button onClick={ask} disabled={loading}>{loading ? "Solving…" : "Solve my doubt"}</button>
        {left !== null && <span className="left">{left} doubts left today</span>}
      </div>
      {error && <p className="err" role="alert">{error}</p>}
      {answer && <div className="answer" aria-live="polite">{answer}</div>}
    </main>
  );
}
