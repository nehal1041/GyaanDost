"use client";
import { useState, useEffect, useRef } from "react";

function pickLang(text) {
  if (/[\u0A80-\u0AFF]/.test(text)) return "gu-IN";
  if (/[\u0900-\u097F]/.test(text)) return "hi-IN";
  return "en-IN";
}
function speakable(text) {
  return text
    .replace(/\*\*/g, "")
    .split("\n")
    .map(l => l.trim())
    .filter(Boolean)
    .filter(l => !/^[\d\s+\-−×÷=^²³√()\/.,:%]+$/.test(l))
    .join(". ");
}
function findVoice(code) {
  const vs = window.speechSynthesis.getVoices();
  const norm = v => v.lang.replace("_", "-").toLowerCase();
  return vs.find(v => norm(v) === code.toLowerCase()) || vs.find(v => norm(v).startsWith(code.slice(0, 2).toLowerCase())) || null;
}

export function Listen({ text }) {
  const [has, setHas] = useState(false);
  const [playing, setPlaying] = useState(false);
  const run = useRef(0);
  const code = pickLang(text);

  useEffect(() => {
    if (!("speechSynthesis" in window)) return;
    const synth = window.speechSynthesis;
    const check = () => setHas(!!findVoice(code));
    check();
    synth.addEventListener("voiceschanged", check);
    return () => { synth.removeEventListener("voiceschanged", check); run.current += 1; synth.cancel(); };
  }, [code]);

  if (!has) return null;

  function toggle() {
    const synth = window.speechSynthesis;
    run.current += 1;
    synth.cancel();
    if (playing) { setPlaying(false); return; }
    const id = run.current;
    const voice = findVoice(code);
    const chunks = (speakable(text).match(/[^.!?।]+[.!?।]?/g) || []).map(s => s.trim()).filter(Boolean);
    let i = 0;
    setPlaying(true);
    const next = () => {
      if (id !== run.current) return;
      if (i >= chunks.length) { setPlaying(false); return; }
      const u = new SpeechSynthesisUtterance(chunks[i++]);
      u.lang = code;
      if (voice) u.voice = voice;
      u.rate = 0.95;
      u.onend = next;
      u.onerror = () => { if (id === run.current) setPlaying(false); };
      synth.speak(u);
    };
    next();
  }

  return (
    <button type="button" className={"btn listen" + (playing ? " live" : "")} onClick={toggle} aria-pressed={playing}>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4z" /><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13" /></svg>
      {playing ? "Stop" : "Listen"}
    </button>
  );
}
