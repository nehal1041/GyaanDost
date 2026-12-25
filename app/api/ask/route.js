import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { FREE_LIMIT, getBoard, levelText, subjectsFor } from "../../lib/boards";
import { loadAccount } from "../../lib/plan";

export const maxDuration = 60;

const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const TEXT_MODEL = process.env.TEXT_MODEL || "openai/gpt-oss-120b";
const VISION_MODEL = process.env.VISION_MODEL || "qwen/qwen3.8-27b";

const LANG_RULE = {
  Gujarati: "Write the WHOLE answer in Gujarati (ગુજરાતી) script only. Do NOT add Hindi or English translations, not even in brackets. Numbers, maths symbols and formulas stay as they are.",
  Hindi: "Write the WHOLE answer in Hindi (Devanagari script) only. Do NOT add Gujarati or English translations, not even in brackets. Numbers, maths symbols and formulas stay as they are.",
  English: "Write the WHOLE answer in simple English only. Do NOT add Gujarati or Hindi translations, not even in brackets.",
};

function cleanAnswer(s) {
  return s
    .replace(/<think>[\s\S]*?<\/think>/g, "")
    .replace(/\*\*/g, "")
    .replace(/^#{1,6}\s*/gm, "")
    .replace(/\\\(|\\\)|\\\[|\\\]/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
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

  const { subject, lang, q, image } = await req.json();
  if (!subjectsFor(acct.cls, acct.stream).includes(subject)) return NextResponse.json({ error: "This subject is not part of your class." }, { status: 400 });
  const text = (q || "").trim();
  if (!text && !image) return NextResponse.json({ error: "Question is empty." }, { status: 400 });
  if (text.length > 1500) return NextResponse.json({ error: "Question is too long." }, { status: 400 });
  if (image && (!image.startsWith("data:image/") || image.length > 3000000)) return NextResponse.json({ error: "Photo is too large. Try a smaller photo." }, { status: 400 });
  if (!process.env.GROQ_API_KEY) return NextResponse.json({ error: "Server is missing GROQ_API_KEY." }, { status: 500 });

  const { pro, limit } = acct;

  const { data: used, error: uerr } = await admin.rpc("use_question", { p_user: user.id, p_limit: limit });
  if (uerr) return NextResponse.json({ error: "Limit check failed: " + uerr.message }, { status: 500 });
  if (used === -1) return NextResponse.json({ error: pro ? "Daily limit reached. Come back tomorrow." : "You've used today's " + FREE_LIMIT + " free doubts. Come back tomorrow or upgrade." }, { status: 429 });

  const L = LANG_RULE[lang] ? lang : "English";
  const system = `You are GyaanDost, a patient tutor for ${level} students following the ${board.syllabus}. Subject: ${subject}.
ANSWER LANGUAGE: ${L}. ${LANG_RULE[L]}
Explain step by step in simple words suited to Class ${cls}. Use plain text only: no markdown, no ** or ### symbols, no tables, and no LaTeX such as \\( \\) or \\[ \\]. Write maths like 2x + 6 = 14, with powers as 4^2 or 4², one step per line, numbered 1, 2, 3. For maths and science show every calculation step. After the steps, write one line that starts with "Answer:" (or the same word in ${L}) giving the final answer. Then end with one short exam-writing tip on its own last line. If a photo is given, first write the question you read from it, then solve it. If the photo is unclear, say so and ask for a clearer photo. If you are not sure of something, say so instead of guessing. Do not help with cheating on live exams.`;

  const asked = text || "Solve the question in this photo.";
  const userContent = image
    ? [{ type: "text", text: asked + "\n\n(Reply only in " + L + ".)" }, { type: "image_url", image_url: { url: image } }]
    : asked + "\n\n(Reply only in " + L + ".)";

  async function fail(msg) {
    await admin.rpc("refund_question", { p_user: user.id });
    return NextResponse.json({ error: msg }, { status: 502 });
  }

  const payload = JSON.stringify({ model: image ? VISION_MODEL : TEXT_MODEL, temperature: 0.2, max_tokens: image ? 700 : 2500, messages: [{ role: "system", content: system }, { role: "user", content: userContent }] });
  const started = Date.now();

  try {
    // The free AI plan allows only so much per minute. If it says "wait a few seconds", wait here and try again.
    let d = null, ok = false;
    for (let t = 0; t < 4; t++) {
      const r = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + process.env.GROQ_API_KEY },
        body: payload,
      });
      d = await r.json().catch(() => ({}));
      if (r.ok) { ok = true; break; }
      if (r.status === 429) {
        const m = /try again in ([\d.]+)\s*(ms|s)/i.exec((d.error && d.error.message) || "");
        const secs = m ? (m[2].toLowerCase() === "ms" ? parseFloat(m[1]) / 1000 : parseFloat(m[1])) : 8;
        const w = Math.min(Math.ceil(secs) + 1, 25);
        if (Date.now() - started + w * 1000 < 48000) { await new Promise(res => setTimeout(res, w * 1000)); continue; }
        return fail("The AI is busy right now. Please try again in a minute.");
      }
      break;
    }
    if (!ok) return fail("Could not get an answer right now. Please try again.");
    const answer = cleanAnswer(d.choices?.[0]?.message?.content || "");
    if (!answer) return fail("No answer received. Please try again.");
    return NextResponse.json({ answer, left: Math.max(0, limit - used) });
  } catch {
    return fail("Could not reach the AI service.");
  }
}
