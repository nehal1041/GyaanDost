import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import crypto from "crypto";
import { normKey } from "../../../lib/boards";

const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const DAY = 24 * 60 * 60 * 1000;

export async function POST(req) {
  const token = (req.headers.get("authorization") || "").replace("Bearer ", "");
  if (!token) return NextResponse.json({ error: "Please sign in first." }, { status: 401 });
  const { data: u } = await admin.auth.getUser(token);
  const user = u && u.user;
  if (!user) return NextResponse.json({ error: "Your login expired. Please sign in again." }, { status: 401 });

  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  if (!keyId || !keySecret) return NextResponse.json({ error: "Payments are not set up yet." }, { status: 500 });

  const { razorpay_order_id: orderId, razorpay_payment_id: paymentId, razorpay_signature: signature } = await req.json();
  if (!orderId || !paymentId || !signature) return NextResponse.json({ error: "Missing payment details." }, { status: 400 });

  const expected = crypto.createHmac("sha256", keySecret).update(orderId + "|" + paymentId).digest("hex");
  const a = Buffer.from(expected), b = Buffer.from(String(signature));
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return NextResponse.json({ error: "Payment signature did not match." }, { status: 400 });

  let order;
  try {
    const r = await fetch("https://api.razorpay.com/v1/orders/" + orderId, { headers: { Authorization: "Basic " + Buffer.from(keyId + ":" + keySecret).toString("base64") } });
    order = await r.json();
    if (!r.ok) return NextResponse.json({ error: "Could not check the order." }, { status: 502 });
  } catch {
    return NextResponse.json({ error: "Could not reach the payment service." }, { status: 502 });
  }
  if (order.status !== "paid") return NextResponse.json({ error: "Payment is not complete yet." }, { status: 400 });
  if (!order.notes || order.notes.user_id !== user.id) return NextResponse.json({ error: "This payment belongs to another account." }, { status: 403 });
  const key = normKey(order.notes.key || order.notes.board);

  const { error: perr } = await admin.from("payments").insert({ payment_id: paymentId, order_id: orderId, user_id: user.id, amount: order.amount });
  if (perr) {
    if (perr.code === "23505") return NextResponse.json({ ok: true, already: true });
    return NextResponse.json({ error: "Could not save the payment: " + perr.message }, { status: 500 });
  }

  const { data: rows } = await admin.from("profiles").select("*").eq("id", user.id);
  const p = rows && rows[0];
  const now = Date.now();
  const stillActive = p && p.plan === "pro" && p.plan_until && new Date(p.plan_until).getTime() > now;
  // Extend only if the current pass is for the same board. Otherwise start a new 30 days.
  const base = stillActive && normKey(p.plan_board || "GSEB") === key ? new Date(p.plan_until).getTime() : now;
  const planUntil = new Date(base + 30 * DAY).toISOString();

  const { error: werr } = await admin.from("profiles").upsert({ id: user.id, plan: "pro", plan_until: planUntil, plan_board: key });
  if (werr) return NextResponse.json({ error: "Payment saved but the pass could not be set: " + werr.message }, { status: 500 });
  return NextResponse.json({ ok: true, until: planUntil, key });
}
