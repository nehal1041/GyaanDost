export const metadata = { title: "Pricing - GyaanDost" };

export default function Pricing() {
  return (
    <main>
      <p><a href="/">← Back to GyaanDost</a></p>
      <h1><span>Pricing</span></h1>
      <p className="sub">Simple pricing. No hidden charges. All prices are in Indian Rupees (INR).</p>

      <h2>Free</h2>
      <p>₹0. You get 5 doubts every day, with step-by-step answers in Gujarati, Hindi or English.</p>

      <h2>Pro pass</h2>
      <p>₹99 for 30 days, as a one-time payment. You get up to 300 doubts every day for 30 days. It does not renew automatically, and we never charge you again unless you buy another pass.</p>

      <h2>How to pay</h2>
      <p>Payments are handled securely by Razorpay. You can pay with UPI, debit or credit card, or netbanking. We never see or store your card or bank details.</p>

      <h2>Questions</h2>
      <p>See our <a href="/refund">Refund policy</a> or <a href="/contact">contact us</a>.</p>
    </main>
  );
}
