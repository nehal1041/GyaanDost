import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";

export async function POST(req) {
  const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
  const token = (req.headers.get("authorization") || "").replace("Bearer ", "");
  const { data: { user } } = await admin.auth.getUser(token);
  if (!user) return NextResponse.json({ error: "Please sign in again." }, { status: 401 });

  const keyId = process.env.RAZORPAY_KEY_ID;
  const secret = process.env.RAZORPAY_KEY_SECRET;
  if (!keyId || !secret) return NextResponse.json({ error: "Payments are not set up yet." }, { status: 500 });

  const amount = Number(process.env.PRO_PRICE_PAISE) || 9900;
  const r = await fetch("https://api.razorpay.com/v1/orders", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Basic " + Buffer.from(keyId + ":" + secret).toString("base64"),
    },
    body: JSON.stringify({ amount, currency: "INR", receipt: "gd_" + Date.now(), notes: { user_id: user.id } }),
  });
  const o = await r.json();
  if (!r.ok) return NextResponse.json({ error: (o.error && o.error.description) || "Could not start the payment." }, { status: 502 });
  return NextResponse.json({ keyId, orderId: o.id, amount: o.amount, email: user.email });
}
