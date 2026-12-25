"use client";
import { useState, useEffect, useRef } from "react";
import { supabase } from "../lib/supabase";
import logo from "../logo.png";
import { track } from "../lib/track";
import { useAccount, SetupCard, profileText } from "../Account";
import { subjectsFor, SUBJECT_COLORS } from "../lib/boards";

const LANGS = [["Gujarati", "ગુજરાતી"], ["Hindi", "हिन्दी"], ["English", "English"]];
const MAX_PHOTOS = 5;
const MAX_ALL = 10;
const wait = ms => new Promise(r => setTimeout(r, ms));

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
    img.onerror = () => reject(new Error("Could not read a photo. Use JPG or PNG photos."));
    img.src = url;
  });
}

// Splits a typed list into separate questions.
// Numbered lists (1. 2. 3. or Q1 Q2 or 1) 2) ) are split at each number. Otherwise a blank line, or a new line, starts a new question.
function splitQuestions(text) {
  const lines = text.replace(/\r/g, "").split("\n");
  const NUM = /^\s*(?:Q\.?\s*)?\(?\d{1,2}\s*[.):]\s+/i;
  const out = [];
  if (lines.some(l => NUM.test(l))) {
    let cur = null;
    for (const l of lines) {
      if (NUM.test(l)) { if (cur) out.push(cur); cur = l.replace(NUM, "").trim(); }
      else if (l.trim()) { cur = cur === null ? l.trim() : cur + "\n" + l.trim(); }
    }
    if (cur) out.push(cur);
  } else if (/\n\s*\n/.test(text.trim())) {
    for (const b of text.trim().split(/\n\s*\n/)) if (b.trim()) out.push(b.trim());
  } else {
    for (const l of lines) if (l.trim()) out.push(l.trim());
  }
  return out.filter(Boolean);
}

function AnswerBody({ text }) {
  const lines = text.split("\n").map(l => l.trim()).filter(Boolean);
  return (
    <div className="model">
      {lines.map((l, i) => {
        const m = l.match(/^(\d+)[.)]\s+(.*)$/);
        if (m) return <div className="step" key={i}><span className="num">{m[1]}</span><p>{m[2]}</p></div>;
        if (/^(answer|ans\b|ઉત્તર|उत्तर)/i.test(l)) return <p className="final" key={i}>{l}</p>;
        return <p key={i}>{l}</p>;
      })}
    </div>
  );
}

export default function Many() {
  const [session, setSession] = useState(null);
  const [ready, setReady] = useState(false);
  const [subject, setSubject] = useState("");
  const [lang, setLang] = useState("English");
  const [text, setText] = useState("");
  const [photos, setPhotos] = useState([]);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [items, setItems] = useState(null);
  const [left, setLeft] = useState(null);
  const outRef = useRef(null);
  const { acc, reload } = useAccount(session);
  const subjects = acc && acc.setup ? subjectsFor(acc.cls, acc.stream) : [];
  useEffect(() => { if (subjects.length && !subjects.includes(subject)) setSubject(subjects[0]); }, [acc]);
  useEffect(() => { if (acc && acc.setup) setLeft(acc.left); }, [acc]);
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); setReady(true); });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);
  useEffect(() => {
    if ((busy || items) && outRef.current && window.innerWidth < 920) outRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [busy, items === null]);

  const typed = splitQuestions(text);
  const total = typed.length + photos.length;

  async function addPhotos(e) {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    setError("");
    if (!files.length) return;
    if (photos.length + files.length > MAX_PHOTOS) { setError("You can add up to " + MAX_PHOTOS + " photos. Each photo is one question."); return; }
    try {
      const out = [];
      for (const f of files) out.push(await resizeImage(f));
      setPhotos(p => [...p, ...out]);
    } catch (err) { setError(err.message); }
  }

  async function askOne(item) {
    // Returns { answer } or { error, limit }. If the AI is busy (the question is refunded by the server), waits and tries again.
    for (let t = 0; t < 3; t++) {
      let r, d;
      try {
        r = await fetch("/api/ask", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + session.access_token }, body: JSON.stringify({ subject, lang, q: item.q, image: item.image }) });
        d = await r.json().catch(() => ({}));
      } catch { d = { error: "Could not reach the server." }; r = { ok: false, status: 0 }; }
      if (r.ok) { setLeft(d.left); return { answer: d.answer }; }
      if (r.status === 429) { setLeft(0); return { error: d.error || "Daily limit reached.", limit: true }; }
      if (r.status === 401 || r.status === 400) return { error: d.error || "Something went wrong." };
      if (t < 2) { setStatus("Still working on it. Please keep this page open…"); await wait(9000); continue; }
      return { error: "Could not solve this one. Please try again." };
    }
  }

  async function solve(list, indexes) {
    let stopped = false;
    for (let n = 0; n < indexes.length; n++) {
      const i = indexes[n];
      if (stopped) { setItems(cur => cur.map((x, k) => (k === i ? { ...x, state: "limit" } : x))); continue; }
      setStatus("Solving " + (n + 1) + " of " + indexes.length + "…");
      setItems(cur => cur.map((x, k) => (k === i ? { ...x, state: "working" } : x)));
      const res = await askOne(list[i]);
      if (res.answer) {
        setItems(cur => cur.map((x, k) => (k === i ? { ...x, state: "done", answer: res.answer } : x)));
        if (list[i].q) track(session, { kind: "doubt", subject, q: list[i].q });
        else track(session, { kind: "doubt", subject, q: "" });
      } else {
        if (res.limit) stopped = true;
        setItems(cur => cur.map((x, k) => (k === i ? { ...x, state: res.limit ? "limit" : "failed", error: res.error } : x)));
      }
    }
  }

  async function run() {
    setError("");
    if (!total) { setError("Type your questions or add photos first."); return; }
    if (total > MAX_ALL) { setError("You can ask up to " + MAX_ALL + " questions at a time."); return; }
    if (typed.some(t => t.length > 1500)) { setError("One of the questions is too long. Keep each question under 1500 letters."); return; }
    if (left !== null && total > left) { setError("You have " + left + " doubt" + (left === 1 ? "" : "s") + " left today, but this needs " + total + ". Remove some questions" + (left === 0 ? "." : " or try again tomorrow.")); return; }
    const list = [...typed.map(q => ({ q, image: "", label: "" })), ...photos.map((image, i) => ({ q: "", image, label: "Photo " + (i + 1) }))].map(x => ({ ...x, state: "wait", answer: "", error: "" }));
    setItems(list);
    setBusy(true);
    await solve(list, list.map((_, i) => i));
    setStatus("");
    setBusy(false);
  }

  async function retryFailed() {
    setError("");
    const idx = items.map((x, i) => (x.state === "failed" || x.state === "limit" ? i : -1)).filter(i => i >= 0);
    if (!idx.length) return;
    setBusy(true);
    setItems(cur => cur.map(x => (x.state === "failed" || x.state === "limit" ? { ...x, state: "wait", error: "" } : x)));
    await solve(items, idx);
    setStatus("");
    setBusy(false);
  }

  async function copyAll() {
    const t = items.map((x, i) => "Q" + (i + 1) + ". " + (x.q || x.label) + "\n" + (x.answer || "(not solved)")).join("\n\n");
    try { await navigator.clipboard.writeText(t); setStatus("Copied."); setTimeout(() => setStatus(""), 1500); }
    catch { setError("Could not copy."); }
  }

  const brand = <a className="brand" href="/"><img src={logo.src} alt="" height={44} style={{ width: "auto", display: "block" }} /><span className="wordmark">Gyaan<i>Dost</i></span></a>;
  if (!ready) return <div className="shell"><p className="sub" style={{ paddingTop: 24 }}>Loading…</p></div>;
  if (!session) {
    return (
      <div className="shell">
        <div className="topbar">{brand}</div>
        <section className="hero bandhani"><div className="say"><h1>Ask many questions</h1><p>Please sign in first.</p></div></section>
        <a className="btn primary" href="/">Go to sign in</a>
      </div>
    );
  }
  const topbar = (
    <div className="topbar">
      {brand}
      <div className="who"><a className="linkbtn" href="/">Home</a><a className="linkbtn" href="/study">Study</a></div>
    </div>
  );
  if (!acc) return <div className="shell">{topbar}<p className="sub" style={{ paddingTop: 16 }}>Loading…</p></div>;
  if (!acc.setup) return <div className="shell">{topbar}<SetupCard session={session} onDone={reload} /></div>;

  const done = items ? items.filter(x => x.state === "done").length : 0;
  const bad = items ? items.filter(x => x.state === "failed" || x.state === "limit").length : 0;

  return (
    <div className="shell">
      {topbar}
      <a className="btn" href="/" style={{ display: "inline-flex", margin: "0 0 12px" }}>← Back to home</a>
      <section className="hero bandhani">
        <div className="say">
          <h1>Ask many questions at once</h1>
          <p>Type a list or add photos. You get every answer, one below the other.</p>
          <span className="pill">{profileText(acc)}</span>
        </div>
      </section>

      <div className="grid">
        <section className="panel">
          <div className="group">
            <span className="label" id="sb">Subject</span>
            <div className="chips" role="group" aria-labelledby="sb">
              {subjects.map((s, i) => <button key={s} className="chip" aria-pressed={subject === s} onClick={() => setSubject(s)} disabled={busy} style={{ "--c": SUBJECT_COLORS[i % SUBJECT_COLORS.length] }}>{s}</button>)}
            </div>
          </div>
          <div className="group">
            <span className="label" id="ln">Answer in</span>
            <div className="seg" role="group" aria-labelledby="ln">
              {LANGS.map(([l, t]) => <button key={l} aria-pressed={lang === l} onClick={() => setLang(l)} disabled={busy}>{t}</button>)}
            </div>
          </div>
          <div className="group">
            <label className="label" htmlFor="ql">Type or paste your questions</label>
            <textarea id="ql" rows={8} value={text} disabled={busy} onChange={e => setText(e.target.value)} placeholder={"1. Solve 2x + 6 = 14\n2. What is photosynthesis?\n3. Find the area of a circle of radius 7 cm"} />
            <p className="sub" style={{ margin: "6px 0 0", fontSize: ".92rem" }}>Number each question (1. 2. 3.) or leave a blank line between them.{typed.length > 0 && " I found " + typed.length + " question" + (typed.length === 1 ? "" : "s") + "."}</p>
          </div>
          <div className="group">
            <span className="label">Photos ({photos.length} of {MAX_PHOTOS}). One photo is one question.</span>
            {photos.length > 0 && (
              <div className="pgrid">
                {photos.map((p, i) => (
                  <div className="pthumb" key={i}>
                    <img src={p} alt={"Photo " + (i + 1)} />
                    <b>Photo {i + 1}</b>
                    {!busy && <span><button className="linkbtn" onClick={() => setPhotos(photos.filter((_, j) => j !== i))}>Remove</button></span>}
                  </div>
                ))}
              </div>
            )}
            <label className="btn" style={{ cursor: busy || photos.length >= MAX_PHOTOS ? "not-allowed" : "pointer", opacity: busy || photos.length >= MAX_PHOTOS ? 0.5 : 1 }}>
              + Add photos
              <input type="file" accept="image/*" multiple disabled={busy || photos.length >= MAX_PHOTOS} onChange={addPhotos} style={{ display: "none" }} />
            </label>
          </div>
          <div className="actions">
            <button className="btn primary" onClick={run} disabled={busy}>{busy ? "Working…" : total ? "Solve " + total + " question" + (total === 1 ? "" : "s") : "Solve all"}</button>
          </div>
          <p className="sub" style={{ margin: "10px 0 0", fontSize: ".92rem" }}>Each question uses 1 doubt{total > 0 && " (this uses " + total + ")"}.{left !== null && " " + left + " left today."} Have a whole exam paper? <a href="/paper">Solve the full paper for 1 doubt</a>.</p>
          {error && <p className="note err" role="alert">{error}</p>}
        </section>

        <div ref={outRef} style={{ scrollMarginTop: 12 }}>
          {items ? (
            <div className="panel">
              <h2 style={{ margin: "0 0 8px", fontFamily: "var(--display)", fontWeight: 800 }}>Answers: {subject}</h2>
              {busy ? <p className="working-line"><span className="bounce" aria-hidden="true"><i /><i /><i /></span>{status}</p>
                : <p className="sub" style={{ margin: "0 0 8px" }}>{done} of {items.length} solved.{status && " " + status}</p>}
              <div className="actions">
                <button className="btn" onClick={copyAll} disabled={busy || !done}>Copy all</button>
                {!busy && bad > 0 && <button className="btn primary" onClick={retryFailed}>Try {bad} again</button>}
              </div>
              <p className="aiwarn" style={{ margin: "10px 0" }}>AI can sometimes be wrong. Please check important answers with your textbook or teacher.</p>
              <div className="study-list">
                {items.map((x, i) => (
                  <div className="qcard" key={i}>
                    <p className="qtext"><span className="num">{i + 1}</span><span style={{ whiteSpace: "pre-line" }}>{x.q || x.label}</span></p>
                    {x.state === "done" ? <AnswerBody text={x.answer} />
                      : x.state === "working" ? <p className="sub" style={{ margin: "8px 0 0" }}>Solving…</p>
                      : x.state === "limit" ? <p className="note err" style={{ margin: "8px 0 0" }}>Today's doubts are finished, so this one was not solved. You were not charged for it.</p>
                      : x.state === "failed" ? <p className="note err" style={{ margin: "8px 0 0" }}>{x.error || "Could not solve this one."} You were not charged for it.</p>
                      : <p className="sub" style={{ margin: "8px 0 0" }}>Waiting…</p>}
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="empty">
              <img src={logo.src} alt="" height={56} style={{ width: "auto" }} />
              <h2>Your answers will show up here</h2>
              <ol>
                <li><span className="num">1</span>Pick the subject and language</li>
                <li><span className="num">2</span>Type your list, or add photos</li>
                <li><span className="num">3</span>Press the button. Answers appear one by one</li>
              </ol>
            </div>
          )}
        </div>
      </div>
      <p className="footer"><a href="/pricing">Pricing</a> · <a href="/refund">Refunds</a> · <a href="/contact">Contact</a> · <a href="/privacy">Privacy</a> · <a href="/terms">Terms</a></p>
    </div>
  );
}
