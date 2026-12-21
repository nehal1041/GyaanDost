import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";

const FREE_LIMIT = 5;
const PRO_LIMIT = 300;

export async function GET(req) {
  const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
  const token = (req.headers.get("authorization") || "").replace("Bearer ", "");
  const { data: { user } } = await admin.auth.getUser(token);
  if (!user) return NextResponse.json({ error: "Please sign in again." }, { status: 401 });

  const { data: prof } = await admin.from("profiles").select("plan, plan_until").eq("id", user.id).maybeSingle();
  const pro = !!(prof && prof.plan === "pro" && prof.plan_until && new Date(prof.plan_until).getTime() > Date.now());

  const day = new Date().toISOString().slice(0, 10);
  const { data: u } = await admin.from("usage").select("count").eq("user_id", user.id).eq("day", day).maybeSingle();
  const used = (u && u.count) || 0;
  const left = Math.max(0, (pro ? PRO_LIMIT : FREE_LIMIT) - used);

  return NextResponse.json({ pro, until: pro ? prof.plan_until : null, left });
}
