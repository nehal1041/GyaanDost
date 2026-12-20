import { NextResponse } from "next/server";

// Basic per-IP limit. In-memory, so it resets on cold starts: replace with a database
// (and user login) before you charge money.
const hits = new Map();
const MAX_PER_DAY_PER_IP = 30;

export async function POST(req) {
  const ip = (req.headers.get("x-forwarded-for") || "unknown").split(",")[0];
  const day = new Date().toISOString().slice(0, 10);
  const key = ip + day;
  const n = (hits.get(key) || 0) + 1;
  hits.set(key, n);
  if (n > MAX_PER_DAY_PER_IP) return NextResponse.json({ error: "Daily limit reached." }, { status: 429 });

  const { cls, subject, lang, q } = await req.json();
  if (!q || q.length > 1500) return NextResponse.json({ error: "Question is empty or too long." }, { status: 400 });
  if (!process.env.GROQ_API_KEY) return NextResponse.json({ error: "Server is missing GROQ_API_KEY." }, { status: 500 });

  const system = `You are Abhyas, a patient tutor for Class ${cls} students following the Gujarat board (GSEB/NCERT) syllabus. Subject: ${subject}.
Reply in ${lang}. Explain step by step in simple words suited to Class ${cls}. For maths and science, show every calculation step and the final answer clearly. Give a short tip on how to write this answer in an exam. If you are not sure of something, say so instead of guessing. Do not help with cheating on live exams.`;

  try {
    const r = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + process.env.GROQ_API_KEY },
      body: JSON.stringify({ model: "llama-3.3-70b-versatile", temperature: 0.3, max_tokens: 900, messages: [{ role: "system", content: system }, { role: "user", content: q }] }),
    });
    const d = await r.json();
    if (!r.ok) return NextResponse.json({ error: "AI service is busy. Try again in a minute." }, { status: 502 });
    return NextResponse.json({ answer: d.choices?.[0]?.message?.content || "No answer received." });
  } catch {
    return NextResponse.json({ error: "Could not reach the AI service." }, { status: 502 });
  }
}
