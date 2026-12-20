"use client";
import { useState, useEffect } from "react";

const SUBJECTS = ["Maths", "Science", "Social Science", "English", "Gujarati", "Hindi", "Physics", "Chemistry", "Biology", "Accountancy", "Economics"];
const LANGS = ["Gujarati", "Hindi", "English"];
const FREE_PER_DAY = 5;

function todayKey() { return "abhyas-" + new Date().toISOString().slice(0, 10); }

export default function Home() {
  const [cls, setCls] = useState("10");
  const [subject, setSubject] = useState("Maths");
  const [lang, setLang] = useState("Gujarati");
  const [q, setQ] = useState("");
  const [answer, setAnswer] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [used, setUsed] = useState(0);

  useEffect(() => { try { setUsed(Number(localStorage.getItem(todayKey())) || 0); } catch {} }, []);

  async function ask() {
    setError(""); setAnswer("");
    if (!q.trim()) return setError("Type your question first.");
    if (used >= FREE_PER_DAY) return setError("You've used today's " + FREE_PER_DAY + " free doubts. Come back tomorrow or upgrade.");
    setLoading(true);
    try {
      const r = await fetch("/api/ask", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ cls, subject, lang, q }) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Something went wrong. Try again.");
      setAnswer(d.answer);
      const n = used + 1; setUsed(n);
      try { localStorage.setItem(todayKey(), String(n)); } catch {}
    } catch (e) { setError(e.message); }
    setLoading(false);
  }

  return (
    <main>
      <h1><span>Abhyas</span></h1>
      <p className="sub">Ask a school doubt. Get it solved step by step.</p>
      <div className="row">
        <select aria-label="Class" value={cls} onChange={e => setCls(e.target.value)}>{[8,9,10,11,12].map(c => <option key={c} value={c}>Class {c}</option>)}</select>
        <select aria-label="Subject" value={subject} onChange={e => setSubject(e.target.value)}>{SUBJECTS.map(s => <option key={s}>{s}</option>)}</select>
        <select aria-label="Answer language" value={lang} onChange={e => setLang(e.target.value)}>{LANGS.map(l => <option key={l}>{l}</option>)}</select>
      </div>
      <textarea aria-label="Your doubt" value={q} onChange={e => setQ(e.target.value)} placeholder="Write your question here, in any language" />
      <div className="row" style={{ marginTop: 12, alignItems: "center" }}>
        <button onClick={ask} disabled={loading}>{loading ? "Solving…" : "Solve my doubt"}</button>
        <span className="left">{Math.max(0, FREE_PER_DAY - used)} free doubts left today</span>
      </div>
      {error && <p className="err" role="alert">{error}</p>}
      {answer && <div className="answer" aria-live="polite">{answer}</div>}
    </main>
  );
}
