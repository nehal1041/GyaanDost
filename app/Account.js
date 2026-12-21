"use client";
import { useState, useEffect } from "react";
import { BOARDS, STREAMS, isSenior, getBoard, getStream } from "./lib/boards";

export function isComplete(v) {
  return !!(v && BOARDS.some(b => b.id === v.board) && Number(v.cls) >= 8 && Number(v.cls) <= 12 && (!isSenior(v.cls) || STREAMS.some(s => s.id === v.stream)));
}

export function readSaved() {
  try {
    const s = JSON.parse(window.localStorage.getItem("gd_setup"));
    return isComplete(s) ? s : null;
  } catch { return null; }
}
export function writeSaved(v) {
  try { window.localStorage.setItem("gd_setup", JSON.stringify(v)); } catch {}
}
function clearSaved() {
  try { window.localStorage.removeItem("gd_setup"); } catch {}
}

// Loads the student's account (locked board, class, stream, Pro pass, doubts left).
export function useAccount(session) {
  const [acc, setAcc] = useState(null);

  async function reload() {
    if (!session) return;
    const headers = { "Content-Type": "application/json", Authorization: "Bearer " + session.access_token };
    try {
      let r = await fetch("/api/me", { headers });
      let d = await r.json();
      if (r.ok && !d.setup) {
        const s = readSaved();
        if (s) {
          const rr = await fetch("/api/profile", { method: "POST", headers, body: JSON.stringify(s) });
          if (rr.ok) {
            clearSaved();
            r = await fetch("/api/me", { headers });
            d = await r.json();
          }
        }
      }
      if (r.ok) setAcc(d);
    } catch {}
  }
  useEffect(() => { if (session) reload(); else setAcc(null); }, [session]);
  return { acc, reload };
}

// Three dropdowns: Board, Class, Stream (only for Class 11 and 12).
export function ProfileForm({ value, onChange }) {
  const set = (k, v) => onChange({ ...value, [k]: v, ...(k === "cls" && Number(v) < 11 ? { stream: "" } : {}) });
  return (
    <>
      <div className="group">
        <label className="label" htmlFor="pf-b">Board</label>
        <select id="pf-b" className="field sel" value={value.board} onChange={e => set("board", e.target.value)}>
          <option value="">Select your board</option>
          {BOARDS.map(b => <option key={b.id} value={b.id}>{b.label}</option>)}
        </select>
      </div>
      <div className="group">
        <label className="label" htmlFor="pf-c">Standard (class)</label>
        <select id="pf-c" className="field sel" value={value.cls} onChange={e => set("cls", e.target.value)}>
          <option value="">Select your class</option>
          {[8, 9, 10, 11, 12].map(c => <option key={c} value={c}>Class {c}</option>)}
        </select>
      </div>
      {isSenior(value.cls) && (
        <div className="group">
          <label className="label" htmlFor="pf-s">Stream</label>
          <select id="pf-s" className="field sel" value={value.stream} onChange={e => set("stream", e.target.value)}>
            <option value="">Select your stream</option>
            {STREAMS.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select>
        </div>
      )}
    </>
  );
}

export const LOCK_NOTE = "Choose carefully. Your board, class and stream are locked to your account. To change them later, contact us.";

// Shown after sign-in if the student has not chosen yet (for example, signed in on a new phone).
export function SetupCard({ session, onDone }) {
  const [v, setV] = useState({ board: "", cls: "", stream: "" });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  async function save() {
    setErr(""); setBusy(true);
    try {
      const r = await fetch("/api/profile", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + session.access_token }, body: JSON.stringify(v) });
      const d = await r.json();
      if (!r.ok) setErr(d.error || "Could not save.");
      else { clearSaved(); await onDone(); }
    } catch { setErr("Could not reach the server. Try again."); }
    setBusy(false);
  }
  return (
    <section className="panel" style={{ maxWidth: 520 }}>
      <h2 style={{ fontFamily: "var(--display)", fontWeight: 800, fontSize: "1.5rem", margin: "0 0 12px" }}>Tell us your class</h2>
      <ProfileForm value={v} onChange={setV} />
      <p className="sub" style={{ fontSize: ".92rem" }}>{LOCK_NOTE}</p>
      <div className="actions"><button className="btn primary" disabled={busy || !isComplete(v)} onClick={save}>{busy ? "Saving…" : "Save and start"}</button></div>
      {err && <p className="note err" role="alert">{err}</p>}
    </section>
  );
}

export function profileText(acc) {
  if (!acc || !acc.setup) return "";
  return getBoard(acc.board).label + " · Class " + acc.cls + (acc.stream ? " · " + getStream(acc.stream).label : "");
}
