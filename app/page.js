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
    supabase.auth.getSession().then(({ data })
