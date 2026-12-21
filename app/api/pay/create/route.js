import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { planKey, priceFor } from "../../../lib/boards";
import { loadAccount } from "../../../lib/plan";

const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });

export async function POST(req) {
  const token = (req.headers.get("authorization") || "").replace("Bearer ", "");
  if (!token) return NextResponse.json({ error: "Please sign in first." }, { status: 401 });
  const { data: u } = await admin.auth.getUser(token);
  const user = u && u.user;
  if (!user) return NextResponse.json({ error: "Your login expired. Please sign in again." }, { status: 401 });

  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  if (!keyId || !keySecret) return NextResponse.json({ error: "Payments are not set up yet." }, { status: 500 });

  const acct = await loadAccount(admin, user.id);
  if (!acct.setup) return NextResponse.json({ error: "Please choose your board and class first." }, { status: 400 });
  const key = planKey(acct.board, acct.cls, acct.stream);
  const price = priceFor(acct.board, acct.cls, acct.stream);

  try {
    const r = await fetch("https://api.razorpay.com/v1/orders", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Basic " + Buffer.from(keyId + ":" + keySecret).toString("base64") },
      body: JSON.stringify({ amount: price, currency: "INR", receipt: "gd_" + Date.now(), notes: { user_id: user.id, key } }),
    });
    const d = await r.json();
    if (!r.ok) return NextResponse.json({ error: "Could not create the order: " + (d.error?.description || r.status) }, { status: 502 });
    return NextResponse.json({ keyId, orderId: d.id, amount: d.amount, email: user.email || "" });
  } catch {
    return NextResponse.json({ error: "Could not reach the payment service." }, { status: 502 });
  }
}
