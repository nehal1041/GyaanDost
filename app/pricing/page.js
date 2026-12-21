import { BOARDS, STREAMS, rupees, FREE_LIMIT, PRO_LIMIT } from "../lib/boards";

export const metadata = { title: "Pricing - GyaanDost" };

export default function Pricing() {
  return (
    <main>
      <p><a href="/">← Back to GyaanDost</a></p>
      <h1><span>Pricing</span></h1>
      <p className="sub">Simple prices for students. No auto-renewal, no hidden charges.</p>

      <h2>Free</h2>
      <p>₹0. {FREE_LIMIT} doubts or study sets every day, for every board and class.</p>

      <h2>Pro pass</h2>
      <p>A Pro pass gives {PRO_LIMIT} doubts or study sets every day for 30 days. It is a one-time payment, and it does not renew by itself. The price depends on your board, and for Class 11 and 12 on your stream:</p>
      {BOARDS.map(b => (
        <div key={b.id}>
          <h3 style={{ margin: "16px 0 4px" }}>{b.label}</h3>
          <ul>
            <li>Class 8 to 10: ₹{rupees(b.price)}</li>
            {STREAMS.map(s => <li key={s.id}>Class 11 and 12 {s.label}: ₹{rupees(b.price + s.add)}</li>)}
          </ul>
        </div>
      ))}
      <p>A Pro pass works for the board and class group (or stream) you bought it for. You pay with UPI, cards or net banking through Razorpay.</p>

      <h2>Refunds</h2>
      <p>See our <a href="/refund">refund policy</a>. Questions? <a href="/contact">Contact us</a>.</p>
    </main>
  );
}
