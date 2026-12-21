import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import crypto from "crypto";

export const dynamic = "force-dynamic";

export async function POST(req) {
  const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
  const token = (req.headers.get("authorization") || "").replace("Bearer ", "");
  const { data: { user } } = await admin.auth.getUser(token);
  if (!user) return NextResponse.json({ error: "Please sign in again." }, { status: 401 });

  const keyId = process.env.RAZORPAY_KEY_ID;
  const secret = process.env.RAZORPAY_KEY_SECRET;
  const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = await req.json();
  if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
    return NextResponse.json({ error: "Missing payment details." }, { status: 400 });
  }

  const expected = crypto.createHmac("sha256", secret).update(razorpay_order_id + "|" + razorpay_payment_id).digest("hex");
  const a = Buffer.from(expected), b = Buffer.from(String(razorpay_signature));
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return NextResponse.json({ error: "Payment signature did not match." }, { status: 400 });
  }

  const or = await fetch("https://api.razorpay.com/v1/orders/" + razorpay_order_id, {
    headers: { Authorization: "Basic " + Buffer.from(keyId + ":" + secret).toString("base64") },
  });
  const order = await or.json();
  if (!or.ok || order.status !== "paid" || !order.notes || order.notes.user_id !== user.id) {
    return NextResponse.json({ error: "Payment could not be confirmed." }, { status: 400 });
  }

  const ins = await admin.from("payments").insert({
    payment_id: razorpay_payment_id, order_id: razorpay_order_id, user_id: user.id, amount: order.amount,
  });
  if (ins.error) {
    if (ins.error.code === "23505") return NextResponse.json({ ok: true, already: true });
    return NextResponse.json({ error: "Could not save the payment: " + ins.error.message }, { status: 500 });
  }

  const { data: prof } = await admin.from("profiles").select("plan_until").eq("id", user.id).maybeSingle();
  const now = Date.now();
  const base = prof && prof.plan_until && new Date(prof.plan_until).getTime() > now ? new Date(prof.plan_until).getTime() : now;
  const until = new Date(base + 30 * 24 * 60 * 60 * 1000).toISOString();
  const up = await admin.from("profiles").upsert({ id: user.id, plan: "pro", plan_until: until });
  if (up.error) return NextResponse.json({ error: "Could not activate Pro: " + up.error.message }, { status: 500 });

  return NextResponse.json({ ok: true, until });
}
