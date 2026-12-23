import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { FREE_LIMIT, getBoard, levelText, subjectsFor } from "../../lib/boards";
import { loadAccount } from "../../lib/plan";

export const maxDuration = 60;

const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const TEXT_MODEL = process.env.TEXT_MODEL || "openai/gpt-oss-120b";

const LANG_RULE = {
  Gujarati: "Write all the text values in Gujarati (ગુજરાતી) script only. No Hindi or English translations.",
  Hindi: "Write all the text values in Hindi (Devanagari script) only. No Gujarati or English translations.",
  English: "Write all the text values in simple English only.",
};

const TASKS = {
  quiz: `Make exactly 6 multiple-choice questions from the student's notes. Use only facts that are in the notes. Return JSON: {"items":[{"q":"question","options":["a","b","c","d"],"answer":0,"why":"one short sentence"}]}. "options" must have exactly 4 short strings with no A/B/C/D labels. "answer" is the index 0 to 3 of the correct option. Spread the correct answers across different positions.`,
  cards: `Make exactly 10 flashcards from the student's notes. Use only facts that are in the notes. Return JSON: {"items":[{"front":"a short question or term","back":"the answer in at most 2 short sentences"}]}.`,
    paper: `Make a 20-mark practice paper on the given topic in board-exam style: exactly 9 questions in 4 sections. Section A: 4 multiple-choice questions of 1 mark each (write the 4 options inside the question text as (a) (b) (c) (d), each on a new line separated by \\n). Section B: 2 questions of 2 marks each. Section C: 2 questions of 3 marks each. Section D: 1 question of 6 marks. Return JSON: {"items":[{"section":"Section A","q":"question","marks":1,"answer":"model answer written the way a student should write it in the exam, with the length matching the marks. 1 mark: only the correct option letter and its text. 2 marks: 3 to 4 lines. 3 marks: 5 to 7 lines. 6 marks: a full answer of 12 to 18 lines with a heading, every step of the working, the proper format (for accounts, maths or science show the full statement or formula and each calculation) and a short conclusion. Separate lines with \\n."}]}. Keep the sections in order A, B, C, D.`,
  gujcet: `Make exactly 10 multiple-choice questions in the style of GUJCET (the Gujarat Common Entrance Test for engineering and pharmacy) on the given topic, from the Class 11 and 12 syllabus. Mix concept questions and short numerical questions. Return JSON: {"items":[{"q":"question","options":["a","b","c","d"],"answer":0,"why":"one short sentence explaining the answer"}]}. "options" must have exactly 4 short strings with no A/B/C/D labels. "answer" is the index 0 to 3 of the correct option. Spread the correct answers across different positions.`,
    exam: `Make exactly 5 exam-style questions on the given topic, like a board paper: two questions of 1 mark, two of 2 marks and one of 4 marks. Return JSON: {"items":[{"q":"question","marks":1,"answer":"model answer written the way a student should write it in the exam, with the length matching the marks. 1 mark: 1 to 2 lines. 2 marks: 3 to 4 lines. 4 marks: 8 to 12 lines with every step shown. Separate lines with \\n"}]}.`,
};

function cleanText(s) {
  return String(s == null ? "" : s)
    .replace(/\*\*/g, "")
    .replace(/^#{1,6}\s*/gm, "")
    .replace(/\\\(|\\\)|\\\[|\\\]/g, "")
    .trim();
}

function parseJson(raw) {
  const s = raw.replace(/<think>[\s\S]*?<\/think>/g, "");
  const a = s.indexOf("{"), b = s.lastIndexOf("}");
  if (a < 0 || b <= a) return null;
  try { return JSON.parse(s.slice(a, b + 1)); } catch { return null; }
}

function normalize(mode, data) {
  const arr = data && Array.isArray(data.items) ? data.items : [];
  if (mode === "paper") {
    return arr.filter(i => i && i.q && i.answer).map(i => ({ section: cleanText(i.section), q: cleanText(i.q), marks: Number(i.marks) || 1, answer: cleanText(i.answer) }));
  }
  if (mode === "quiz" || mode === "gujcet") {
    return arr
      .filter(i => i && i.q && Array.isArray(i.options) && i.options.length === 4 && Number.isInteger(i.answer) && i.answer >= 0 && i.answer <= 3)
      .map(i => ({ q: cleanText(i.q), options: i.options.map(cleanText), answer: i.answer, why: cleanText(i.why) }));
  }
  if (mode === "cards") {
    return arr.filter(i => i && i.front && i.back).map(i => ({ front: cleanText(i.front), back: cleanText(i.back) }));
  }
  return arr.filter(i => i && i.q && i.answer).map(i => ({ q: cleanText(i.q), marks: Number(i.marks) || 1, answer: cleanText(i.answer) }));
}

export async function POST(req) {
  const token = (req.headers.get("authorization") || "").replace("Bearer ", "");
  if (!token) return NextResponse.json({ error: "Please sign in first." }, { status: 401 });
  const { data: u } = await admin.auth.getUser(token);
  const user = u && u.user;
  if (!user) return NextResponse.json({ error: "Your login expired. Please sign in again." }, { status: 401 });

  const acct = await loadAccount(admin, user.id);
  if (!acct.setup) return NextResponse.json({ error: "Please choose your board and class first." }, { status: 400 });
  const board = getBoard(acct.board);
  const cls = acct.cls;
  const level = levelText(acct.cls, acct.stream);

  const { mode, subject, lang, notes } = await req.json();
  if (!subjectsFor(acct.cls, acct.stream).includes(subject)) return NextResponse.json({ error: "This subject is not part of your class." }, { status: 400 });
  if (!TASKS[mode]) return NextResponse.json({ error: "Unknown study tool." }, { status: 400 });
  if (mode === "gujcet") {
    if (!(Number(acct.cls) >= 11 && acct.stream === "SCI")) return NextResponse.json({ error: "GUJCET prep is for Class 11 and 12 Science students." }, { status: 400 });
    if (!["Physics", "Chemistry", "Maths", "Biology"].includes(subject)) return NextResponse.json({ error: "GUJCET covers Physics, Chemistry, Maths and Biology." }, { status: 400 });
  }
  const isTopic = mode === "exam" || mode === "paper" || mode === "gujcet";
  const input = String(notes || "").trim();
  if (isTopic ? input.length < 3 : input.length < 40) {
    return NextResponse.json({ error: isTopic ? "Type a chapter or topic first." : "Paste a few lines of notes first (at least 40 characters)." }, { status: 400 });
  }
  if (input.length > (isTopic ? 300 : 4000)) {
    return NextResponse.json({ error: isTopic ? "Topic is too long." : "Notes are too long. Paste up to about 4000 characters." }, { status: 400 });
  }
  if (!process.env.GROQ_API_KEY) return NextResponse.json({ error: "Server is missing GROQ_API_KEY." }, { status: 500 });

  const { pro, limit } = acct;

  const { data: used, error: uerr } = await admin.rpc("use_question", { p_user: user.id, p_limit: limit });
  if (uerr) return NextResponse.json({ error: "Limit check failed: " + uerr.message }, { status: 500 });
  if (used === -1) return NextResponse.json({ error: pro ? "Daily limit reached. Come back tomorrow." : "You've used today's " + FREE_LIMIT + " free tries. Come back tomorrow, or upgrade from the Ask a doubt page." }, { status: 429 });

  const L = LANG_RULE[lang] ? lang : "English";
  const system = `You are GyaanDost, a study helper for ${level} students following the ${board.syllabus}. Subject: ${subject}.
${LANG_RULE[L]} The JSON keys must stay exactly in English as shown. Use plain text in the values: no markdown, no ** or ### symbols, no LaTeX. Write maths like 2x + 6 = 14. Reply with ONLY the JSON object and nothing else.
TASK: ${TASKS[mode]}`;
  const userMsg = isTopic ? "Topic: " + input : "Notes:\n" + input;

  async function fail(msg) {
    await admin.rpc("refund_question", { p_user: user.id });
    return NextResponse.json({ error: msg }, { status: 502 });
  }

  try {
    const r = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + process.env.GROQ_API_KEY },
            body: JSON.stringify({ model: TEXT_MODEL, temperature: 0.3, max_tokens: mode === "paper" ? 7000 : 4500, messages: [{ role: "system", content: system }, { role: "user", content: userMsg }] }),
    });
    const d = await r.json();
    if (!r.ok) return fail("AI error: " + (d.error?.message || r.status));
    const items = normalize(mode, parseJson(d.choices?.[0]?.message?.content || ""));
    if (items.length < (mode === "exam" ? 3 : mode === "quiz" ? 3 : mode === "paper" || mode === "gujcet" ? 5 : 4)) return fail("Could not make this one. Please try again.");
    return NextResponse.json({ items, left: Math.max(0, limit - used) });
  } catch {
    return fail("Could not reach the AI service.");
  }
}
