import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { BOARDS, STREAMS, isSenior } from "../../lib/boards";
import { loadAccount } from "../../lib/plan";

const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });

// Saves the student's board, class and stream ONCE. After that it is locked.
export async function POST(req) {
  const token = (req.headers.get("authorization") || "").replace("Bearer ", "");
  if (!token) return NextResponse.json({ error: "Please sign in first." }, { status: 401 });
  const { data: u } = await admin.auth.getUser(token);
  const user = u && u.user;
  if (!user) return NextResponse.json({ error: "Your login expired. Please sign in again." }, { status: 401 });

  const existing = await loadAccount(admin, user.id);
  if (existing.setup) return NextResponse.json({ error: "Your board and class are already set. To change them, please contact us." }, { status: 409 });

  const { board, cls, stream } = await req.json();
  const c = Number(cls);
  if (!BOARDS.some(b => b.id === board)) return NextResponse.json({ error: "Choose your board." }, { status: 400 });
  if (!(c >= 8 && c <= 12)) return NextResponse.json({ error: "Choose your class." }, { status: 400 });
  if (isSenior(c) && !STREAMS.some(s => s.id === stream)) return NextResponse.json({ error: "Choose your stream." }, { status: 400 });

  const { error } = await admin.from("profiles").upsert({ id: user.id, board, cls: c, stream: isSenior(c) ? stream : null });
  if (error) return NextResponse.json({ error: "Could not save: " + error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
