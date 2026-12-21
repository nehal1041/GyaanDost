"use client";
import { useState, useEffect, useRef } from "react";

const CODES = { Gujarati: "gu-IN", Hindi: "hi-IN", English: "en-IN" };

export function Mic({ lang, onText }) {
  const [ok, setOk] = useState(false);
  const [on, setOn] = useState(false);
  const [err, setErr] = useState("");
  const rec = useRef(null);
  useEffect(() => {
    setOk(!!(window.SpeechRecognition || window.webkitSpeechRecognition));
    return () => { try { rec.current && rec.current.stop(); } catch (e) {} };
  }, []);
  if (!ok) return null;
  function toggle() {
    if (on) { try { rec.current && rec.current.stop(); } catch (e) {} return; }
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    const r = new SR();
    r.lang = CODES[lang] || "en-IN";
    r.interimResults = false;
    r.continuous = false;
    r.onresult = e => {
      let t = "";
      for (let i = e.resultIndex; i < e.results.length; i++) t += e.results[i][0].transcript;
      if (t.trim()) onText(t.trim());
    };
    r.onerror = e => {
      setOn(false);
      setErr(e.error === "not-allowed" ? "Please allow the microphone in your browser." : "Could not hear you. Please try again.");
    };
    r.onend = () => setOn(false);
    setErr("");
    rec.current = r;
    setOn(true);
    try { r.start(); } catch (e) { setOn(false); }
  }
  return (
    <span className="micwrap">
      <button type="button" className={"btn mic" + (on ? " live" : "")} onClick={toggle} aria-pressed={on}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="9" y="2" width="6" height="12" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v4" /></svg>
        {on ? "Listening… tap to stop" : "Speak"}
      </button>
      {err && <small className="micerr">{err}</small>}
    </span>
  );
}

export function Install() {
  const [ev, setEv] = useState(null);
  const [ios, setIos] = useState(false);
  const [done, setDone] = useState(false);
  const [tip, setTip] = useState(false);
  useEffect(() => {
    const standalone = window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone;
    if (standalone) { setDone(true); return; }
    setIos(/iphone|ipad|ipod/i.test(navigator.userAgent));
    const h = e => { e.preventDefault(); setEv(e); };
    const d = () => setDone(true);
    window.addEventListener("beforeinstallprompt", h);
    window.addEventListener("appinstalled", d);
    return () => { window.removeEventListener("beforeinstallprompt", h); window.removeEventListener("appinstalled", d); };
  }, []);
  if (done) return null;
  if (ev) return <> · <button className="linkbtn" onClick={async () => { ev.prompt(); try { await ev.userChoice; } catch (e) {} setEv(null); }}>Install app</button></>;
  if (ios) return <> · <button className="linkbtn" onClick={() => setTip(!tip)}>Install app</button>{tip && <span className="sub"> Tap the Share button, then “Add to Home Screen”.</span>}</>;
  return null;
}
