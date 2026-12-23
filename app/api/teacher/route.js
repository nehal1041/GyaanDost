import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { studentSummary, codeFrom } from "../../lib/teacherStats";

export const dynamic = "force-dynamic";
const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });

async function who(req) {
  const token = (req.headers.get("authorization") || "").replace("Bearer ", "");
  if (!token) return null;
  const { data: u } = await admin.auth.getUser(token);
  return (u && u.user) || null;
}
// Only people whose email is listed in the "teachers" table.
async function teacher(req) {
  const user = await who(req);
  if (!user || !user.email) return { status: 401 };
  const { data } = await admin.from("teachers").select("email").eq("email", user.email.toLowerCase()).limit(1);
  if (!data || !data.length) return { status: 403 };
  return { user };
}
function deny(t) {
  return NextResponse.json({ error: t.status === 401 ? "Please sign in first." : "This page is for teachers." }, { status: t.status });
}
async function ownClass(teacherId, id) {
  const { data } = await admin.from("classes").select("id,name,code").eq("id", String(id || "")).eq("teacher_id", teacherId).limit(1);
  return data && data[0];
}

export async function GET(req) {
  const t = await teacher(req);
  if (!t.user) return deny(t);
  const id = new URL(req.url).searchParams.get("class");

  if (!id) {
    const { data: cls } = await admin.from("classes").select("id,name,code,created_at").eq("teacher_id", t.user.id).order("created_at", { ascending: false });
    const out = [];
    for (const c of cls || []) {
      const { count } = await admin.from("class_members").select("user_id", { count: "exact", head: true }).eq("class_id", c.id);
      out.push({ id: c.id, name: c.name, code: c.code, members: count || 0 });
    }
    return NextResponse.json({ classes: out });
  }

  const cl = await ownClass(t.user.id, id);
  if (!cl) return NextResponse.json({ error: "Class not found." }, { status: 404 });
  const { data: mem } = await admin.from("class_members").select("user_id,joined_at,student_name").eq("class_id", cl.id);
  const members = mem || [];
  const ids = members.map(m => m.user_id);
  const since = new Date(Date.now() - 30 * 86400000).toISOString();
  const [profs, emails, progs, dres] = await Promise.all([
    ids.length ? admin.from("profiles").select("id,board,cls,stream").in("id", ids) : { data: [] },
    Promise.all(ids.map(uid => admin.auth.admin.getUserById(uid).then(r => (r.data && r.data.user && r.data.user.email) || "(no email)").catch(() => "(no email)"))),
    Promise.all(ids.map(uid => admin.from("progress").select("kind,subject,score,total,created_at").eq("user_id", uid).gte("created_at", since).limit(800).then(r => r.data || []))),
    ids.length ? admin.from("doubts").select("user_id,subject,question,created_at").in("user_id", ids).gte("created_at", since).order("created_at", { ascending: false }).limit(400) : { data: [] },
  ]);
  const pmap = {};
  for (const p of profs.data || []) pmap[p.id] = p;
  const dmap = {};
  for (const d of dres.data || []) {
    // Only doubts asked after the student joined this class.
    const m = members.find(x => x.user_id === d.user_id);
    if (!m || new Date(d.created_at) < new Date(m.joined_at)) continue;
    (dmap[d.user_id] = dmap[d.user_id] || []).push({ subject: d.subject, question: d.question, at: d.created_at });
  }
  const students = members.map((m, i) => {
    const p = pmap[m.user_id] || {};
    return {
            name: m.student_name || "",
      email: emails[i],
      board: p.board || null, cls: p.cls || null, stream: p.stream || null,
      joined: m.joined_at,
      ...studentSummary(progs[i]),
      doubtList: (dmap[m.user_id] || []).slice(0, 20),
    };
  }).sort((a, b) => (b.last ? new Date(b.last).getTime() : 0) - (a.last ? new Date(a.last).getTime() : 0));

  const weekAgo = Date.now() - 7 * 86400000;
  const weakCount = {};
  for (const s of students) if (s.weak) weakCount[s.weak] = (weakCount[s.weak] || 0) + 1;
  const topWeak = Object.entries(weakCount).sort((a, b) => b[1] - a[1])[0];
  const avgs = students.filter(s => s.avg !== null).map(s => s.avg);
  const summary = {
    students: students.length,
    activeWeek: students.filter(s => s.last && new Date(s.last).getTime() >= weekAgo).length,
    doubts: students.reduce((n, s) => n + s.doubts, 0),
    avg: avgs.length ? Math.round(avgs.reduce((a, b) => a + b, 0) / avgs.length) : null,
    topWeak: topWeak ? topWeak[0] : null,
  };
  return NextResponse.json({ cls: { id: cl.id, name: cl.name, code: cl.code }, summary, students });
}

export async function POST(req) {
  const t = await teacher(req);
  if (!t.user) return deny(t);
  let b;
  try { b = await req.json(); } catch { return NextResponse.json({ error: "Bad request." }, { status: 400 }); }

  if (b.action === "create") {
    const name = String(b.name || "").trim().slice(0, 40);
    if (name.length < 2) return NextResponse.json({ error: "Please type a class name." }, { status: 400 });
    const { count } = await admin.from("classes").select("id", { count: "exact", head: true }).eq("teacher_id", t.user.id);
    if ((count || 0) >= 8) return NextResponse.json({ error: "You can have up to 8 classes." }, { status: 400 });
    for (let i = 0; i < 6; i++) {
      const code = codeFrom();
      const { data, error } = await admin.from("classes").insert({ teacher_id: t.user.id, name, code }).select("id,name,code").limit(1);
      if (!error && data && data[0]) return NextResponse.json({ ok: true, cls: data[0] });
    }
    return NextResponse.json({ error: "Could not make the class. Please try again." }, { status: 500 });
  }

  if (b.action === "remove") {
    const cl = await ownClass(t.user.id, b.class_id);
    if (!cl) return NextResponse.json({ error: "Class not found." }, { status: 404 });
    await admin.from("class_members").delete().eq("class_id", cl.id).eq("user_id", String(b.user_id || ""));
    return NextResponse.json({ ok: true });
  }

  if (b.action === "delete") {
    const cl = await ownClass(t.user.id, b.class_id);
    if (!cl) return NextResponse.json({ error: "Class not found." }, { status: 404 });
    await admin.from("classes").delete().eq("id", cl.id);
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "Bad request." }, { status: 400 });
}
