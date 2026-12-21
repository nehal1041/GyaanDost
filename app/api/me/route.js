import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getBoard } from "../../lib/boards";
import { planFor } from "../../lib/plan";

const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });

export async function GET(req) {
  const token = (req.headers.get("authorization") || "").replace("Bearer ", "");
  if (!token) return NextResponse.json({ error: "Please sign in first." }, { status: 401 });
  const { data: u } = await admin.auth.getUser(token);
  const user = u && u.user;
  if (!user) return NextResponse.json({ error: "Your login expired. Please sign in again." }, { status: 401 });

  const board = getBoard(new URL(req.url).searchParams.get("board"));
  const plan = await planFor(admin, user.id, board.id);

  const day = new Date().toISOString().slice(0, 10);
  const { data: rows } = await admin.from("usage").select("*").eq("user_id", user.id).eq("day", day);
  const used = rows && rows[0] ? Number(rows[0].count) || 0 : 0;

  return NextResponse.json({ pro: plan.pro, proBoard: plan.proBoard, until: plan.until, left: Math.max(0, plan.limit - used) });
}
