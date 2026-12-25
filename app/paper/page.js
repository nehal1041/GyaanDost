"use client";
import { useState, useEffect, useRef } from "react";
import { supabase } from "../lib/supabase";
import logo from "../logo.png";
import { track } from "../lib/track";
import { useAccount, SetupCard, profileText } from "../Account";
import { subjectsFor, SUBJECT_COLORS } from "../lib/boards";

const LANGS = [["Gujarati", "ગુજરાતી"], ["Hindi", "हिन्दी"], ["English", "English"]];
const MAX_PAGES = 8;
const BATCH = 4;

function resizePage(file) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const s = Math.min(1, 1800 / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * s);
      c.height = Math.round(img.height * s);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL("image/jpeg", 0.85));
    };
    img.onerror = () => reject(new Error("Could not read a photo. Use JPG or PNG photos."));
    img.src = url;
  });
}

const PDFJS = "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/";

// Turns each page of a PDF into a photo-like image, inside the student's browser.
async function pdfToImages(file, room) {
  const lib = await import(/* webpackIgnore: true */ PDFJS + "pdf.min.mjs");
  lib.GlobalWorkerOptions.workerSrc = PDFJS + "pdf.worker.min.mjs";
  const doc = await lib.getDocument({ data: await file.arrayBuffer() }).promise;
  if (doc.numPages > room) throw new Error("This PDF has " + doc.numPages + " pages. You can add " + room + " more page" + (room === 1 ? "" : "s") + " (up to 8 in all).");
  const out = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    const v1 = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: Math.min(3, 1800 / Math.max(v1.width, v1.height)) });
    const c = document.createElement("canvas");
    c.width = Math.round(viewport.width);
    c.height = Math.round(viewport.height);
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, c.width, c.height);
    await page.render({ canvasContext: ctx, viewport }).promise;
    out.push(c.toDataURL("image/jpeg", 0.85));
  }
  return out;
}

const TIPS = [
  "Read the whole paper once before you start writing. Spend the first few minutes planning your time.",
  "Start with the questions you know best. It builds confidence and saves time.",
  "Show every step in maths and accounts. Marks are given for the steps, not only the final answer.",
  "For long answers, write short points under clear headings. The examiner can find your marks faster.",
  "Underline the key words in each question before you answer it.",
  "Write the question number clearly and leave a line between two answers.",
  "Keep the last 10 minutes to check your numbers and question numbers.",
  "If there is no negative marking, never leave a multiple choice question blank. Make your best guess.",
  "Practise writing answers by hand with a timer. Speed comes from practice.",
  "Sleep well and drink water the night before an exam. A rested mind remembers more.",
  "Try writing your own answer first, then compare it with the model answer. That is how you learn the most.",
];

function Tips() {
  const [i, setI] = useState(() => Math.floor(Math.random() * TIPS.length));
  useEffect(() => { const t = setInterval(() => setI(n => (n + 1) % TIPS.length), 9000); return () => clearInterval(t); }, []);
  return (
    <div style={{ margin: "12px 0 0", padding: "12px 14px", borderRadius: 14, background: "#fff7dc", color: "#6b4a00", lineHeight: 1.45 }} aria-live="off">
      <b style={{ display: "block", marginBottom: 2 }}>While you wait: exam tip</b>
      {TIPS[i]}
    </div>
  );
}

const wait = ms => new Promise(r => setTimeout(r, ms));

export default function Paper() {
  const [session, setSession] = useState(null);
  const [ready, setReady] = useState(false);
  const [subject, setSubject] = useState("");
  const [lang, setLang] = useState("English");
  const [pages, setPages] = useState([]); // data URLs
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [items, setItems] = useState(null);
  const [left, setLeft] = useState(null);
  const [notice, setNotice] = useState("");
  const jobRef = useRef(null);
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

  async function api(body) {
    const r = await fetch("/api/paper", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + session.access_token }, body: JSON.stringify(body) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error(d.error || "Something went wrong."); e.status = r.status; e.wait = d.wait || 0; throw e; }
    return d;
  }
  // Tries again if the AI says it is busy (it asks us to wait a few seconds) or on a server hiccup.
  async function withRetry(body) {
    for (let t = 0; ; t++) {
      try { return await api(body); }
      catch (e) {
        if (e.wait && t < 8) { setStatus("Still working on it. Please keep this page open…"); await wait(e.wait * 1000); continue; }
        if ((e.status && e.status < 500) || t >= 1) throw e;
        await wait(2500);
      }
    }
  }

  async function addPhotos(e) {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    setError("");
    if (!files.length) return;
    const hasPdf = files.some(f => f.type === "application/pdf" || /\.pdf$/i.test(f.name));
    if (!hasPdf && pages.length + files.length > MAX_PAGES) { setError("You can add up to " + MAX_PAGES + " pages for one paper."); return; }
    setStatus(hasPdf ? "Opening your PDF…" : "");
    try {
      const out = [];
      for (const f of files) {
        if (f.type === "application/pdf" || /\.pdf$/i.test(f.name)) out.push(...(await pdfToImages(f, MAX_PAGES - pages.length - out.length)));
        else out.push(await resizePage(f));
        if (pages.length + out.length > MAX_PAGES) throw new Error("You can add up to " + MAX_PAGES + " pages for one paper.");
      }
      setPages(p => [...p, ...out]);
    } catch (err) { setError(err.message && err.message.startsWith("This PDF") || err.message && err.message.startsWith("You can add") ? err.message : "Could not open this file. Use clear JPG or PNG photos, or a PDF."); }
    setStatus("");
  }
  const move = (i, d) => setPages(p => { const a = p.slice(); const j = i + d; if (j < 0 || j >= a.length) return a; [a[i], a[j]] = [a[j], a[i]]; return a; });

  async function solveBatches(list, indexes) {
    // Solves the given question indexes, 2 groups at a time.
    // Long questions (4 marks or more, or long text) are solved one at a time with more care. Short ones go 4 at a time.
    const groups = [];
    let small = [];
    for (const i of indexes) {
      const q = list[i];
      if (q.marks >= 4 || (!q.marks && q.text.length > 600)) { groups.push([i]); continue; }
      small.push(i);
      if (small.length === BATCH) { groups.push(small); small = []; }
    }
    if (small.length) groups.push(small);
    let next = 0, done = 0;
    const total = indexes.length;
    async function worker() {
      while (next < groups.length) {
        const g = groups[next++];
        try {
          const d = await withRetry({ action: "solve", job: jobRef.current, subject, lang, questions: g.map(i => ({ no: list[i].no, marks: list[i].marks, text: list[i].text })) });
          setItems(cur => cur.map((q, i) => { const k = g.indexOf(i); return k >= 0 ? { ...q, answer: d.answers[k] || null, failed: !d.answers[k] } : q; }));
        } catch (e) {
          if (e.status === 410) throw e;
          setItems(cur => cur.map((q, i) => (g.includes(i) ? { ...q, failed: true } : q)));
        }
        done += g.length;
        setStatus("Solved " + Math.min(done, total) + " of " + total + " questions…");
      }
    }
    await Promise.all([worker(), worker()]);
  }

  async function run() {
    setError("");
    if (!pages.length) { setError("Add at least one photo of the paper."); return; }
    setBusy(true);
    setItems(null);
    setNotice("");
    setStatus("Starting…");
    let started = false;
    try {
      const s = await api({ action: "start", subject, pages: pages.length });
      jobRef.current = s.job;
      started = true;
      setLeft(s.left);

      // Read the pages one by one (the AI allows only so much text per minute), in page order.
      const read = new Array(pages.length);
      let next = 0, got = 0;
      async function reader() {
        while (next < pages.length) {
          const i = next++;
          const d = await withRetry({ action: "read", job: jobRef.current, image: pages[i] });
          read[i] = d;
          got++;
          setStatus("Read " + got + " of " + pages.length + " pages…");
        }
      }
      setStatus("Reading page 1 of " + pages.length + "…");
      await reader();

      // Join the pages into one list. A part that continues from the last page joins the question before it.
      const list = [];
      let sec = "", marks = 0;
      for (const pg of read) {
        for (const q of (pg && pg.questions) || []) {
          if (!q.no && list.length) { list[list.length - 1].text += "\n" + q.text; continue; }
          if (q.section) sec = q.section;
          if (q.marks) marks = q.marks;
          list.push({ no: q.no, section: sec, marks: q.marks || marks, text: q.text, answer: null, failed: false });
        }
      }
      if (!list.length) throw Object.assign(new Error("I could not find any questions in these photos. Please take clear, straight photos of each page in good light."), { status: 422 });
      if (list.length > 70) list.length = 70;
      const nums = Array.from(new Set(list.map(q => parseInt(q.no, 10)).filter(n => Number.isInteger(n) && n > 0 && n < 200))).sort((a, b) => a - b);
      const missing = [];
      for (let n = nums[0]; n < nums[nums.length - 1]; n++) if (!nums.includes(n)) missing.push(n);
      if (missing.length) setNotice("I could not find question " + (missing.length === 1 ? missing[0] : missing[0] + " to " + missing[missing.length - 1]) + ". A page may be missing or not clear. Add that page and solve again if you need it.");
      setItems(list);
      setStatus("Found " + list.length + " questions. Solving…");
      await solveBatches(list, list.map((_, i) => i));
      track(session, { kind: "exam", subject });
      setStatus("");
    } catch (e) {
      setError(e.message || "Something went wrong.");
      if (started && jobRef.current) { try { await api({ action: "refund", job: jobRef.current }); } catch {} }
      setItems(cur => (cur && cur.some(q => q.answer) ? cur : null));
      setStatus("");
    }
    setBusy(false);
  }

  async function retryFailed() {
    setError("");
    setBusy(true);
    const idx = items.map((q, i) => (q.answer ? -1 : i)).filter(i => i >= 0);
    setStatus("Trying " + idx.length + " questions again…");
    setItems(cur => cur.map(q => (q.answer ? q : { ...q, failed: false })));
    try { await solveBatches(items, idx); }
    catch (e) { setError(e.status === 410 ? "This session has ended. Please start the paper again." : e.message); }
    setStatus("");
    setBusy(false);
  }

  function allText() {
    let last = "";
    return items.map(q => {
      const h = q.section && q.section !== last ? "\n" + q.section + "\n" : "";
      last = q.section || last;
      return h + "Q" + (q.no || "") + (q.marks ? " (" + q.marks + (q.marks === 1 ? " mark" : " marks") + ")" : "") +
