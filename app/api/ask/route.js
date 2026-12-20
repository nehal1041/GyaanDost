import { NextResponse } from "next/server";

const hits = new Map();
const MAX_PER_DAY_PER_IP = 30;
const TEXT_MODEL = process.env.TEXT_MODEL || "openai/gpt-oss-120b";
const VISION_MODEL = process.env.VISION_MODEL || "qwen/qwen3.8-27b";

export async function POST(req) {
  const ip = (req.headers.get("x-forwarded-for") || "unknown").split(",")[0];
  const day = new Date().toISOString().slice(0, 10);
  const key = ip + day;
  const n = (hits.get(key) || 0) + 1;
  hits.set(key, n);
  if (n > MAX_PER_DAY_PER_IP) return NextResponse.json({ error: "Daily limit reached." }, { status: 429 });

  const { cls, subject, lang, q, image } = await req.json();
  const text = (q || "").trim();
  if (!text && !image) return NextResponse.json({ error: "Question is empty." }, { status: 400 });
  if (text.length > 1500) return NextResponse.json({ error: "Question is too long." }, { status: 400 });
  if (image && (!image.startsWith("data:image/") || image.length > 3000000)) return NextResponse.json({ error: "Photo is too large. Try a smaller photo." }, { status: 400 });
  if (!process.env.GROQ_API_KEY) return NextResponse.json({ error: "Server is missing GROQ_API_KEY." }, { status: 500 });

  const system = `You are Abhyas, a patient tutor for Class ${cls} students following the Gujarat board (GSEB/NCERT) syllabus. Subject: ${subject}.
Reply ONLY in ${lang}. Write Gujarati in Gujarati script and Hindi in Devanagari script, even if the question is in English. Explain step by step in simple words suited to Class ${cls}. Use plain text only: no markdown, no ** or ### symbols, and no LaTeX such as \\( \\) or \\[ \\]. Write maths like 2x + 6 = 14, one step per line, numbered 1, 2, 3. For maths and science show every calculation step and the final answer clearly. End with one short exam-writing tip. If a photo is given, first write the question you read from it, then solve it. If the photo is unclear, say so and ask for a clearer photo. If you are not sure of something, say so instead of guessing. Do not help with cheating on live exams.`;

  const userContent = image
    ? [{ type: "text", text: text || "Solve the question in this photo." }, { type: "image_url", image_url: { url: image } }]
    : text;

  try {
    const r = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + process.env.GROQ_API_KEY },
      body: JSON.stringify({
        model: image ? VISION_MODEL : TEXT_MODEL,
        temperature: 0.3,
        max_tokens: image ? 900 : 2500,
        messages: [{ role: "system", content: system }, { role: "user", content: userContent }],
      }),
    });
    const d = await r.json();
    if (!r.ok) return NextResponse.json({ error: "AI error: " + (d.error?.message || r.status) }, { status: 502 });
    const answer = (d.choices?.[0]?.message?.content || "").replace(/<think>[\s\S]*?<\/think>/g, "").trim();
    return NextResponse.json({ answer: answer || "No answer received." });
  } catch {
    return NextResponse.json({ error: "Could not reach the AI service." }, { status: 502 });
  }
}
