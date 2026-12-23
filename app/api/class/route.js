import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { loadAccount } from "../../lib/plan";

export const dynamic = "force-dynamic";
const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });

async function who(req) {
  const token = (req.headers.get("authorization") || "").replace("Bearer ", "");
  if (!token) return null;
  const { data: u } = await admin.auth.getUser(token);
  return (u && u.user) || null;
}

// The classes this student has joined.
export async function GET(req) {
  const user = await who(req);
  if (!user) return NextResponse.json({ error: "Please sign in first." }, { status: 401 });
  const { data: m } = await admin.from("class_members").select("class_id").eq("user_id", user.id);
  const ids = (m || []).map(x => x.class_id);
  if (!ids.length) return NextResponse.json({ classes: [] });
  const { data: cl } = await admin.from("classes").select("id,name").in("id", ids);
  return NextResponse.json({ classes: cl || [] });
}

// Join a class with its code.
export async function POST(req) {
  const user = await who(req);
  if (!user) return NextResponse.json({ error: "Please sign in first." }, { status: 401 });
  let b;
  try { b = await req.json(); } catch { return NextResponse.json({ error: "Bad request." }, { status: 400 }); }
  const acct = await loadAccount(admin, user.id);
  if (!acct.setup) return NextResponse.json({ error: "Please finish choosing your board and class first." }, { status: 400 });
  const code = String(b.code || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12);
  if (code.length < 4) return NextResponse.json({ error: "Please type the class code." }, { status: 400 });
  const fullName = String(b.name || "").replace(/\s+/g, " ").trim().slice(0, 40);
  if (fullName.length < 2) return NextResponse.json({ error: "Please type your full name, so your teacher knows who you are." }, { status: 400 });
  const { data: found } = await admin.from("classes").select("id,name").eq("code", code).limit(1);
  const cl = found && found[0];
  if (!cl) return NextResponse.json({ error: "We could not find that class code. Check it with your teacher." }, { status: 404 });
  const { data: mine } = await admin.from("class_members").select("class_id").eq("user_id", user.id);
  if ((mine || []).some(x => x.class_id === cl.id)) {
    await admin.from("class_members").update({ student_name: fullName }).eq("class_id", cl.id).eq("user_id", user.id);
    return NextResponse.json({ ok: true, name: cl.name });
  }
  if ((mine || []).length >= 3) return NextResponse.json({ error: "You can be in up to 3 classes. Leave one first." }, { status: 400 });
  const { count } = await admin.from("class_members").select("user_id", { count: "exact", head: true }).eq("class_id", cl.id);
  if ((count || 0) >= 60) return NextResponse.json({ error: "This class is full. Ask your teacher." }, { status: 400 });
  const { error } = await admin.from("class_members").insert({ class_id: cl.id, user_id: user.id, student_name: fullName });
  if (error) return NextResponse.json({ error: "Could not join. Please try again." }, { status: 500 });
  return NextResponse.json({ ok: true, name: cl.name });
}

// Leave a class.
export async function DELETE(req) {
  const user = await who(req);
  if (!user) return NextResponse.json({ error: "Please sign in first." }, { status: 401 });
  let b;
  try { b = await req.json(); } catch { return NextResponse.json({ error: "Bad request." }, { status: 400 }); }
  await admin.from("class_members").delete().eq("user_id", user.id).eq("class_id", String(b.class_id || ""));
  return NextResponse.json({ ok: true });
}
