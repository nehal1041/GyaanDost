import { BOARDS, rupees, FREE_LIMIT, PRO_LIMIT } from "../lib/boards";

export const metadata = { title: "Pricing - GyaanDost" };

export default function Pricing() {
  return (
    <main>
      <p><a href="/">← Back to GyaanDost</a></p>
      <h1><span>Pricing</span></h1>
      <p className="sub">Simple prices for students. No auto-renewal, no hidden charges.</p>

      <h2>Free</h2>
      <p>₹0. {FREE_LIMIT} doubts or study sets every day, for every board.</p>

      <h2>Pro pass</h2>
      <p>A Pro pass gives {PRO_LIMIT} doubts or study sets every day for 30 days. It is a one-time payment, and it does not renew by itself. The price depends on the board you choose:</p>
      <ul>
        {BOARDS.map(b => <li key={b.id}><b>{b.label}:</b> ₹{rupees(b.price)} for 30 days</li>)}
      </ul>
      <p>A Pro pass works for the board you bought it for. You pay with UPI, cards or net banking through Razorpay.</p>

      <h2>Refunds</h2>
      <p>See our <a href="/refund">refund policy</a>. Questions? <a href="/contact">Contact us</a>.</p>
    </main>
  );
}
