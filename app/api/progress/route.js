import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { subjectsFor } from "../../lib/boards";
import { loadAccount } from "../../lib/plan";
import { buildStats } from "../../lib/stats";

export const dynamic = "force-dynamic";
const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });

async function who(req) {
  const token = (req.headers.get("authorization") || "").replace("Bearer ", "");
  if (!token) return null;
  const { data: u } = await admin.auth.getUser(token);
  return (u && u.user) || null;
}

export async function GET(req) {
  const user = await who(req);
  if (!user) return NextResponse.json({ error: "Please sign in first." }, { status: 401 });
  const since = new Date(Date.now() - 90 * 86400000).toISOString();
  const { data, error } = await admin.from("progress").select("kind,subject,score,total,created_at").eq("user_id", user.id).gte("created_at", since).order("created_at", { ascending: false }).limit(3000);
  if (error) return NextResponse.json({ error: "Could not load your progress." }, { status: 500 });
  return NextResponse.json(buildStats(data || []));
}

const KINDS = ["doubt", "quiz", "cards", "exam", "score"];

export async function POST(req) {
  const user = await who(req);
  if (!user) return NextResponse.json({ error: "Please sign in first." }, { status: 401 });
  let b;
  try { b = await req.json(); } catch { return NextResponse.json({ error: "Bad request." }, { status: 400 }); }
  const acct = await loadAccount(admin, user.id);
  if (!acct.setup) return NextResponse.json({ error: "Profile not set." }, { status: 400 });
  if (!KINDS.includes(b.kind)) return NextResponse.json({ error: "Bad kind." }, { status: 400 });
  if (!subjectsFor(acct.cls, acct.stream).includes(b.subject)) return NextResponse.json({ error: "Bad subject." }, { status: 400 });
  const row = { user_id: user.id, kind: b.kind, subject: b.subject, score: null, total: null };
  if (b.kind === "score") {
    const s = Number(b.score), t = Number(b.total);
    if (!Number.isInteger(s) || !Number.isInteger(t) || t < 1 || t > 20 || s < 0 || s > t) return NextResponse.json({ error: "Bad score." }, { status: 400 });
    row.score = s; row.total = t;
  }
  const { error } = await admin.from("progress").insert(row);
  if (error) return NextResponse.json({ error: "Could not save." }, { status: 500 });

  // Only students who joined a teacher's class have their doubt text kept, so that teacher can read it.
  if (b.kind === "doubt") {
    const { data: m } = await admin.from("class_members").select("class_id").eq("user_id", user.id).limit(1);
    if (m && m.length) {
      const text = String(b.q || "").replace(/\s+/g, " ").trim().slice(0, 300) || "[photo question]";
      await admin.from("doubts").insert({ user_id: user.id, subject: b.subject, question: text });
    }
  }
  return NextResponse.json({ ok: true });
}
