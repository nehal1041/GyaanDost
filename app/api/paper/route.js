import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { FREE_LIMIT, getBoard, levelText, subjectsFor } from "../../lib/boards";
import { loadAccount } from "../../lib/plan";

export const maxDuration = 60;

const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const TEXT_MODEL = process.env.TEXT_MODEL || "openai/gpt-oss-120b";
const VISION_MODEL = process.env.VISION_MODEL || "qwen/qwen3.8-27b";
const MAX_PAGES = 8;
const MAX_QUESTIONS = 70;
const BATCH = 4;

const LANG_RULE = {
  Gujarati: "Write every answer in Gujarati (ગુજરાતી) script only. No Hindi or English translations. Numbers, maths symbols, formulas and accounting terms in tables stay as they are.",
  Hindi: "Write every answer in Hindi (Devanagari script) only. No Gujarati or English translations. Numbers, maths symbols and formulas stay as they are.",
  English: "Write every answer in simple English only.",
};

function clean(s) {
  return String(s == null ? "" : s)
    .replace(/<think>[\s\S]*?<\/think>/g, "")
    .replace(/\*\*/g, "")
    .replace(/^#{1,6}\s*/gm, "")
    .replace(/\\\(|\\\)|\\\[|\\\]/g, "")
    .replace(/\\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function parseJson(raw) {
  const s = String(raw || "").replace(/<think>[\s\S]*?<\/think>/g, "");
  const a = s.indexOf("{"), b = s.lastIndexOf("}");
  if (a < 0 || b <= a) return null;
  try { return JSON.parse(s.slice(a, b + 1)); } catch { return null; }
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

// Calls the AI. If Groq says "too many requests", wait the time it asks for and try again.
async function groq(model, messages, maxTokens, extra) {
  const t0 = Date.now();
  for (let attempt = 0; ; attempt++) {
    const r = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + process.env.GROQ_API_KEY },
      body: JSON.stringify({ model, temperature: 0.2, max_tokens: maxTokens, messages, ...(extra || {}) }),
    });
    const d = await r.json().catch(() => ({}));
    if (r.ok) return d.choices?.[0]?.message?.content || "";
    const msg = (d.error && d.error.message) || "";
    if (r.status === 429) {
      const m = msg.match(/try again in ([\d.]+)\s*(ms|s)/i);
      const secs = Math.ceil(m ? parseFloat(m[1]) * (m[2].toLowerCase() === "ms" ? 0.001 : 1) : 10) + 1;
      if (attempt < 2 && Date.now() - t0 + secs * 1000 < 35000) { await sleep(secs * 1000); continue; }
      const e = new Error("busy");
      e.wait = Math.min(Math.max(secs, 5), 60);
      throw e;
    }
    console.error("paper AI error", r.status, msg.slice(0, 200));
    throw new Error("AI error");
  }
}

const ACC_RULES = `Accountancy rules to apply (these are standard):
- Profit or loss on revaluation is shared by the old partners in their OLD profit-sharing ratio.
- A new partner's premium for goodwill goes to the old partners in their SACRIFICING ratio. Gain or sacrifice = new share minus old share.
- A debit balance of a partner's current account is shown on the ASSETS side of the balance sheet; a credit balance on the liabilities side.
- A partner's capital and current account must agree with the question's instructions (fixed or fluctuating capital).
- Cash flow statement (AS-3, indirect method): start from profit before tax; add non-cash and non-operating expenses (depreciation, goodwill written off, patents amortised, loss on sale of assets, interest paid); subtract non-operating incomes (interest received, dividend received, profit on sale of investments). Interest paid and dividends paid are FINANCING activities. Interest received, dividend received, sale or purchase of fixed assets and investments are INVESTING activities. A transfer to reserve is an appropriation, not an operating cash item.
- To find a purchase of a fixed asset: closing balance = opening balance + purchases - depreciation - book value of assets sold, so purchases = closing - opening + depreciation + book value sold. Investing cash flow = sale proceeds - purchases.
- Journal entries: write "Dr Account ₹amount" then "   To Account ₹amount" and a one-line narration. For dissolution use the Realisation Account, and partners' capital accounts for items taken over by partners.`;

const busyReply = e => NextResponse.json({ error: "The AI is busy. Waiting a little…", wait: e.wait }, { status: 429 });

export async function POST(req) {
  const token = (req.headers.get("authorization") || "").replace("Bearer ", "");
  if (!token) return NextResponse.json({ error: "Please sign in first." }, { status: 401 });
  const { data: u } = await admin.auth.getUser(token);
  const user = u && u.user;
  if (!user) return NextResponse.json({ error: "Your login expired. Please sign in again." }, { status: 401 });
  let b;
  try { b = await req.json(); } catch { return NextResponse.json({ error: "Bad request." }, { status: 400 }); }
  if (!process.env.GROQ_API_KEY) return NextResponse.json({ error: "Server is missing GROQ_API_KEY." }, { status: 500 });

  const acct = await loadAccount(admin, user.id);
  if (!acct.setup) return NextResponse.json({ error: "Please choose your board and class first." }, { status: 400 });
  const subjects = subjectsFor(acct.cls, acct.stream);

  // 1. Start: one doubt for the whole paper, however many pages.
  if (b.action === "start") {
    if (!subjects.includes(b.subject)) return NextResponse.json({ error: "This subject is not part of your class." }, { status: 400 });
    const pages = Number(b.pages);
    if (!Number.isInteger(pages) || pages < 1 || pages > MAX_PAGES) return NextResponse.json({ error: "Add 1 to " + MAX_PAGES + " photos of the paper." }, { status: 400 });
    const { data: used, error: uerr } = await admin.rpc("use_question", { p_user: user.id, p_limit: acct.limit });
    if (uerr) return NextResponse.json({ error: "Limit check failed: " + uerr.message }, { status: 500 });
    if (used === -1) return NextResponse.json({ error: acct.pro ? "Daily limit reached. Come back tomorrow." : "You've used today's " + FREE_LIMIT + " free doubts. Come back tomorrow or upgrade." }, { status: 429 });
    const calls = pages * 4 + Math.ceil(MAX_QUESTIONS / BATCH) * 3 + 8;
    const { data: job, error: jerr } = await admin.from("paper_jobs").insert({ user_id: user.id, calls_left: calls, expires_at: new Date(Date.now() + 40 * 60000).toISOString() }).select("id").single();
    if (jerr || !job) {
      await admin.rpc("refund_question", { p_user: user.id });
      return NextResponse.json({ error: "Could not start. Please try again." }, { status: 500 });
    }
    return NextResponse.json({ job: job.id, left: Math.max(0, acct.limit - used) });
  }

  // Every other step needs a started job. Each AI call uses up one of its calls.
  const jobId = String(b.job || "");
  if (!/^[0-9a-f-]{36}$/i.test(jobId)) return NextResponse.json({ error: "Bad request." }, { status: 400 });

  if (b.action === "refund") {
    const { data: rows } = await admin.from("paper_jobs").update({ refunded: true }).eq("id", jobId).eq("user_id", user.id).eq("refunded", false).eq("answered", 0).select("id");
    if (rows && rows.length) await admin.rpc("refund_question", { p_user: user.id });
    return NextResponse.json({ ok: true });
  }

  const { data: left, error: cerr } = await admin.rpc("use_paper_call", { p_job: jobId, p_user: user.id });
  if (cerr) return NextResponse.json({ error: "Could not continue: " + cerr.message }, { status: 500 });
  if (left === -1) return NextResponse.json({ error: "This paper session has ended. Please start again." }, { status: 410 });

  // 2. Read one photo of the paper and list the questions on it.
  if (b.action === "read") {
    const image = b.image;
    if (typeof image !== "string" || !image.startsWith("data:image/") || image.length > 3400000) return NextResponse.json({ error: "A photo is too large. Try a smaller photo." }, { status: 400 });
    const system = `You read one photo of an exam paper page. Reply with JSON only, in this shape:
{"questions":[{"no":"31","section":"Section C","marks":3,"text":"the full printed question"}],"readable":true}
Rules:
- List every question on this page in order. "text" must hold the whole printed question: all parts, sub-questions, numbers, tables and, for multiple choice, the options (a) (b) (c) (d), each on a new line separated by \\n. Keep the language of the paper (Gujarati, Hindi or English) exactly as printed.
- IGNORE everything handwritten or marked by hand: ticks, circles, crosses, underlines, pencil answers, scribbles, total marks written in a circle. Never copy a handwritten answer.
- "no" is the printed question number. If the top of the page continues a question from the previous page (leftover lines, a table of figures, or option lines that appear before the first numbered question), give that part as the first item with "no" set to "" (empty) and write the table as plain lines, one row per line with columns separated by " | ". Never skip a table.
- Write every table anywhere in a question as plain lines, one row per line, columns separated by " | ", keeping all numbers exactly.
- Do not repeat the question number inside "text".
- "section" is the section heading (for example "Section B") only if a heading is printed on this page above the question, otherwise "". Do not invent one.
- "marks" is the marks for ONE question, from the heading above it (for example "(3 marks each)" means 3). If you cannot see a heading that tells the marks, use 0.
- Skip instructions, notes, headers and footers. If a heading says "any four" or "any three", keep that in the "section" text, for example "Section C (any four)".
- If the page is not an exam paper or cannot be read, return {"questions":[],"readable":false}.
Plain text only, no markdown, no LaTeX.`;
    try {
      const raw = await groq(VISION_MODEL, [{ role: "system", content: system }, { role: "user", content: [{ type: "text", text: "Read this page of the exam paper." }, { type: "image_url", image_url: { url: image } }] }], 5000);
      const d = parseJson(raw);
      if (!d || !Array.isArray(d.questions)) return NextResponse.json({ error: "Could not read this page. Please retake the photo." }, { status: 502 });
      const questions = d.questions.filter(q => q && q.text).slice(0, 40).map(q => ({
        no: clean(q.no).slice(0, 8),
        section: clean(q.section).slice(0, 140),
        marks: Math.min(20, Math.max(0, Number(q.marks) || 0)),
        text: clean(q.text).replace(/^\s*\d{1,3}\s*[).:]\s*/, "").slice(0, 3000),
      }));
      return NextResponse.json({ questions, readable: d.readable !== false });
    } catch (e) {
      if (e.wait) return busyReply(e);
      return NextResponse.json({ error: "Could not read this page. Please try again." }, { status: 502 });
    }
  }

  // 3. Solve a small group of questions.
  if (b.action === "solve") {
    if (!subjects.includes(b.subject)) return NextResponse.json({ error: "This subject is not part of your class." }, { status: 400 });
    const qs = Array.isArray(b.questions) ? b.questions.slice(0, BATCH) : [];
    if (!qs.length) return NextResponse.json({ error: "No questions." }, { status: 400 });
    const L = LANG_RULE[b.lang] ? b.lang : "English";
    const board = getBoard(acct.board);
    const level = levelText(acct.cls, acct.stream);
    const system = `You are GyaanDost, a careful tutor and examiner for ${level} students following the ${board.syllabus}. Subject: ${b.subject}.
You are given a few questions from a real exam paper. Write model answers the way a top student should write them in the exam.
ANSWER LANGUAGE: ${L}. ${LANG_RULE[L]}
Length must match the marks: 1 mark: for multiple choice give the correct option letter and its text and nothing more; otherwise one line. 2 marks: 3 to 4 lines. 3 marks: 5 to 7 lines. 4 marks: 8 to 12 lines. 6 marks or more: a full answer of 12 to 18 lines. If marks is 0 (unknown), judge the length from the question.
For maths, accounts and science, show every step, the proper format (journal entries, ledger or statement layout written as plain lines, formulas) and each calculation, then a clear final answer. If a question says "any N", still answer it.
Use plain text only: no markdown, no ** or ###, no LaTeX. Write tables and statements as plain lines, columns separated by " | ". Separate lines with \\n.
Be exact and honest: use ALL the figures given in the question and never invent figures or extra adjustments. Never force a balance sheet or a total to match. Check that your totals agree (debit equals credit, assets equal liabilities); if they do not, recheck your working. If they still do not agree, say clearly in the answer language: "The totals do not match here. Please check this answer with your teacher."
${b.subject === "Accountancy" ? ACC_RULES : ""}
If a question needs a figure, graph or table that is not in the text, or the text looks garbled, do not guess: say in the answer language that this question could not be read fully and the student should ask it separately with a clear photo. If you are not sure of a fact or a number, say so.
Reply with JSON only: {"answers":[{"i":0,"answer":"..."}]} with one item for each question, using the question's "i".`;
    const payload = qs.map((q, i) => ({ i, no: String(q.no || "").slice(0, 8), marks: Math.min(20, Math.max(0, Number(q.marks) || 0)), question: String(q.text || "").slice(0, 3000) }));
    try {
      const topMarks = Math.max(0, ...payload.map(q => q.marks));
      const hard = topMarks >= 4 || (topMarks === 0 && payload.some(q => q.question.length > 600));
      const extra = /gpt-oss/i.test(TEXT_MODEL) ? { reasoning_effort: hard ? "high" : topMarks >= 2 ? "medium" : "low" } : undefined;
      const raw = await groq(TEXT_MODEL, [{ role: "system", content: system }, { role: "user", content: JSON.stringify(payload) + "\n\n(Reply in " + L + " only, as JSON.)" }], hard ? 9000 : 6500, extra);
      const d = parseJson(raw);
      const arr = d && Array.isArray(d.answers) ? d.answers : [];
      const out = {};
      for (const a of arr) {
        const i = Number(a && a.i);
        const t = clean(a && a.answer);
        if (Number.isInteger(i) && i >= 0 && i < qs.length && t) out[i] = t;
      }
      if (!Object.keys(out).length) return NextResponse.json({ error: "No answer received." }, { status: 502 });
      await admin.from("paper_jobs").update({ answered: 1 }).eq("id", jobId).eq("user_id", user.id);
      return NextResponse.json({ answers: out });
    } catch (e) {
      if (e.wait) return busyReply(e);
      return NextResponse.json({ error: "Could not solve these questions. Please try again." }, { status: 502 });
    }
  }

  return NextResponse.json({ error: "Bad request." }, { status: 400 });
}
