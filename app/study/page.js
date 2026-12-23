"use client";
import { useState, useEffect, useRef } from "react";
import { supabase } from "../lib/supabase";
import logo from "../logo.png";
import { Mic } from "../Extras";
import { track } from "../lib/track";
import { useAccount, SetupCard, profileText } from "../Account";
import { subjectsFor, SUBJECT_COLORS } from "../lib/boards";

const LANGS = [["Gujarati", "ગુજરાતી"], ["Hindi", "हिन्दी"], ["English", "English"]];
const TOOLS = [
  { id: "quiz", name: "Notes to quiz", hint: "Paste your notes. Get 6 questions to test yourself.", ph: "Paste your notes or a textbook paragraph here…", btn: "Make my quiz" },
  { id: "cards", name: "Flashcards", hint: "Paste your notes. Get 10 flip cards to revise fast.", ph: "Paste your notes or a textbook paragraph here…", btn: "Make my flashcards" },
  { id: "exam", name: "Exam practice", hint: "Type a chapter. Get 5 board-style questions with model answers.", ph: "Example: Quadratic equations, or Chapter 4 Carbon and its compounds", btn: "Make my practice questions", topic: true },
  { id: "paper", name: "Practice paper", hint: "Type a chapter. Get a 20-mark paper in board style, with model answers.", ph: "Example: Quadratic equations, or Chapter 4 Carbon and its compounds", btn: "Make my practice paper", topic: true },
  { id: "gujcet", name: "GUJCET prep", hint: "Type a chapter. Get 10 GUJCET-style MCQs. For Class 11 and 12 Science.", ph: "Example: Current electricity, or Chemical bonding", btn: "Make my GUJCET test", topic: true, guj: true },
];
const GUJ = ["Physics", "Chemistry", "Maths", "Biology"];
const REAL = { GSEB: ["gseb.org", "https://www.gseb.org"], CBSE: ["cbseacademic.nic.in", "https://cbseacademic.nic.in"] };

function Quiz({ items, onDone }) {
  const [picked, setPicked] = useState({});
  const done = Object.keys(picked).length;
  const score = items.reduce((n, it, i) => n + (picked[i] === it.answer ? 1 : 0), 0);
  const finished = done === items.length;
  useEffect(() => { if (finished && onDone) onDone(score, items.length); }, [finished]);
  return (
    <div className="study-list">
      {items.map((it, i) => (
        <div className="qcard" key={i}>
          <p className="qtext"><span className="num">{i + 1}</span>{it.q}</p>
          <div className="opts">
            {it.options.map((o, j) => {
              const has = picked[i] !== undefined;
              const cls = has ? (j === it.answer ? "right" : j === picked[i] ? "wrong" : "") : "";
              return <button key={j} className={"opt " + cls} disabled={has} onClick={() => setPicked({ ...picked, [i]: j })}>{o}</button>;
            })}
          </div>
          {picked[i] !== undefined && it.why && <p className="why">{picked[i] === it.answer ? "Correct. " : "Not quite. "}{it.why}</p>}
        </div>
      ))}
      {done === items.length && (
        <div className="score"><b>You scored {score} out of {items.length}</b><span>{score === items.length ? "Perfect! You are exam ready." : score >= items.length / 2 ? "Good job. Revise the ones you missed." : "Read your notes once more and try again."}</span></div>
      )}
    </div>
  );
}

function Cards({ items }) {
  const [i, setI] = useState(0);
  const [flip, setFlip] = useState(false);
  const go = d => { setFlip(false); setI((i + d + items.length) % items.length); };
  const c = items[i];
  return (
    <div className="flash">
      <p className="count">Card {i + 1} of {items.length}</p>
      <button className={"fcard" + (flip ? " back" : "")} onClick={() => setFlip(!flip)} aria-label="Flip the card">
        <span className="side">{flip ? "Answer" : "Question"}</span>
        <span className="ftext">{flip ? c.back : c.front}</span>
        <span className="tapme">Tap to flip</span>
      </button>
      <div className="actions">
        <button className="btn" onClick={() => go(-1)}>Back</button>
        <button className="btn primary" onClick={() => go(1)}>Next</button>
      </div>
    </div>
  );
}

function Exam({ items, paper, board }) {
  const [open, setOpen] = useState({});
  const total = items.reduce((n, it) => n + it.marks, 0);
  const real = REAL[board];
  let last = "";
  return (
    <div className="study-list">
      {paper && <p className="why" style={{ margin: 0 }}>Practice paper in board style, {total} marks. Made by GyaanDost for practice. It is not an actual past paper.</p>}
      {items.map((it, i) => {
        const head = paper && it.section && it.section !== last ? it.section : null;
        if (it.section) last = it.section;
        return (
          <div key={i}>
            {head && <h3 className="sect">{head}</h3>}
            <div className="qcard">
              <p className="qtext"><span className="num">{i + 1}</span>{it.q}<span className="marks">{it.marks} {it.marks === 1 ? "mark" : "marks"}</span></p>
              <button className="btn flat small" onClick={() => setOpen({ ...open, [i]: !open[i] })}>{open[i] ? "Hide model answer" : "Show model answer"}</button>
              {open[i] && <div className="model">{it.answer.split("\n").map((l, k) => <p key={k}>{l}</p>)}</div>}
            </div>
          </div>
        );
      })}
      <p className="why">Try writing your own answer first, then compare.</p>
      {paper && (
        <p className="why">
          Want real sample or past papers? {real ? <>Download them free from <a href={real[1]} target="_blank" rel="noopener noreferrer">{real[0]}</a>.</> : "Download them free from your board's official website."}
        </p>
      )}
    </div>
  );
}

export default function Study() {
  const [session, setSession] = useState(null);
  const [ready, setReady] = useState(false);
  const [tool, setTool] = useState("quiz");
  const [subject, setSubject] = useState("Maths");
  const [lang, setLang] = useState("English");
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);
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
    if ((loading || result) && outRef.current && window.innerWidth < 920) outRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [loading, result]);

  const T = TOOLS.find(t => t.id === tool);
  const gujOk = !!(acc && acc.setup && Number(acc.cls) >= 11 && acc.stream === "SCI");
  const chipSubjects = tool === "gujcet" ? subjects.filter(s => GUJ.includes(s)) : subjects;
  const maxLen = T.topic ? 300 : 4000;

  async function make() {
    setError("");
    setLoading(true);
    setResult(null);
    try {
      const r = await fetch("/api/study", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + session.access_token }, body: JSON.stringify({ mode: tool, subject, lang, notes: text }) });
      const d = await r.json();
      if (!r.ok) setError(d.error || "Something went wrong.");
      else { setResult({ mode: tool, subject, items: d.items, key: Date.now() }); setLeft(d.left); track(session, { kind: tool === "paper" ? "exam" : tool === "gujcet" ? "quiz" : tool, subject }); }
    } catch { setError("Could not reach the server. Check your internet and try again."); }
    setLoading(false);
  }

  const brand = <a className="brand" href="/"><img src={logo.src} alt="" height={44} style={{ width: "auto", display: "block" }} /><span className="wordmark">Gyaan<i>Dost</i></span></a>;

  if (!ready) return <div className="shell"><p className="sub" style={{ paddingTop: 24 }}>Loading…</p></div>;

  if (!session) {
    return (
      <div className="shell">
        <div className="topbar">{brand}</div>
        <section className="hero bandhani"><div className="say"><h1>Study tools</h1><p>Please sign in first to make quizzes and flashcards.</p></div></section>
        <a className="btn primary" href="/">Go to sign in</a>
      </div>
    );
  }

  const topbar = (
    <div className="topbar">
      {brand}
      <div className="who"><a className="linkbtn" href="/">Ask a doubt</a><a className="linkbtn" href="/progress">Progress</a></div>
    </div>
  );
  if (!acc) return <div className="shell">{topbar}<p className="sub" style={{ paddingTop: 16 }}>Loading…</p></div>;
  if (!acc.setup) return <div className="shell">{topbar}<SetupCard session={session} onDone={reload} /></div>;

  return (
    <div className="shell">
      {topbar}

      <section className="hero bandhani">
        <div className="say">
          <h1>Study with your Dost</h1>
          <p>Quizzes, flashcards and practice papers in seconds.</p>
          <span className="pill">{profileText(acc)}</span>
        </div>
      </section>

      <div className="grid">
        <section className="panel">
          <div className="group">
            <span className="label" id="tl">What do you want to make?</span>
            <div className="seg tools" role="group" aria-labelledby="tl">
              {TOOLS.filter(t => !t.guj || gujOk).map(t => <button key={t.id} aria-pressed={tool === t.id} onClick={() => { setTool(t.id); if (t.guj && !GUJ.includes(subject)) setSubject("Physics"); setResult(null); setError(""); }}>{t.name}</button>)}
            </div>
            <p className="sub" style={{ margin: "8px 0 0" }}>{T.hint}</p>
          </div>
          <div className="group">
            <span className="label" id="sb">Subject</span>
            <div className="chips" role="group" aria-labelledby="sb">
              {chipSubjects.map((s, i) => <button key={s} className="chip" aria-pressed={subject === s} onClick={() => setSubject(s)} style={{ "--c": SUBJECT_COLORS[i % SUBJECT_COLORS.length] }}>{s}</button>)}
            </div>
          </div>
          <div className="group">
            <span className="label" id="ln">Language</span>
            <div className="seg" role="group" aria-labelledby="ln">
              {LANGS.map(([l, t]) => <button key={l} aria-pressed={lang === l} onClick={() => setLang(l)}>{t}</button>)}
            </div>
          </div>
          <div className="group">
            <label className="label" htmlFor="notes">{T.topic ? "Chapter or topic" : "Your notes"}</label>
            <textarea id="notes" className="field area" rows={T.topic ? 2 : 8} maxLength={maxLen} value={text} onChange={e => setText(e.target.value)} placeholder={T.ph} />
            {!T.topic && <p className="sub" style={{ margin: "4px 0 0", fontSize: ".9rem" }}>{text.length} / 4000 letters</p>}
          </div>
          <div className="actions">
            <Mic lang={lang} onText={t => setText(v => ((v ? v + " " : "") + t).slice(0, maxLen))} />
            <button className="btn primary" onClick={make} disabled={loading}>{loading ? "Making it…" : T.btn}</button>
          </div>
          <p className="sub" style={{ margin: "10px 0 0", fontSize: ".92rem" }}>Each one uses 1 of your daily doubts.{left !== null && " " + left + " left today."}</p>
          {error && <p className="note err" role="alert">{error}</p>}
        </section>

        <div ref={outRef} style={{ scrollMarginTop: 12 }}>
          {loading ? (
            <div className="panel working"><span className="bounce" aria-hidden="true"><i /><i /><i /></span>Your Dost is preparing it…</div>
          ) : result ? (
            <div className="panel" key={result.key}>
              <h2 style={{ margin: "0 0 12px", fontFamily: "var(--display)", fontWeight: 800 }}>{TOOLS.find(t => t.id === result.mode).name}</h2>
              {(result.mode === "quiz" || result.mode === "gujcet") && <Quiz items={result.items} onDone={(sc, tot) => track(session, { kind: "score", subject: result.subject, score: sc, total: tot })} />}
              {result.mode === "cards" && <Cards items={result.items} />}
              {(result.mode === "exam" || result.mode === "paper") && <Exam items={result.items} paper={result.mode === "paper"} board={acc.board} />}
                              <p className="aiwarn">AI can sometimes be wrong. Please check important answers with your textbook or teacher.</p>
            </div>
          ) : (
            <div className="empty">
              <img src={logo.src} alt="" height={56} style={{ width: "auto" }} />
              <h2>Your study set will show up here</h2>
              <ol>
                <li><span className="num">1</span>Pick a tool, class and subject</li>
                <li><span className="num">2</span>Paste your notes or type a chapter</li>
                <li><span className="num">3</span>Press the button and start learning</li>
              </ol>
            </div>
          )}
        </div>
      </div>
      <p className="footer"><a href="/pricing">Pricing</a> · <a href="/refund">Refunds</a> · <a href="/contact">Contact</a> · <a href="/privacy">Privacy</a> · <a href="/terms">Terms</a></p>
    </div>
  );
}
