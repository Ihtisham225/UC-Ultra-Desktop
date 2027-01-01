import { REFUND_WINDOW_DAYS } from "@/lib/billing-rules";

import { LegalLayout } from "@/components/LegalLayout";

export default function Refunds() {
  return (
    <LegalLayout
      title="Refund Policy"
      description={`UCU's ${REFUND_WINDOW_DAYS}-day money-back guarantee and how to request a refund.`}
      path="/refunds"
      updated="January 2027"
    >
      <p>
        We want you to be happy with UCU. We offer a <strong>{REFUND_WINDOW_DAYS}-day money-back guarantee</strong> on
        the first payment for a plan, sold by Tech Town Swat.
      </p>

      <h2>Eligibility</h2>
      <ul>
        <li>You may request a full refund within <strong>{REFUND_WINDOW_DAYS} days</strong> of the day we approve your first payment for a plan.</li>
        <li>Renewals and upgrades are not refundable.</li>
        <li>Each branch can have one refund in any 12 months.</li>
        <li>A refund ends the subscription it was paid for.</li>
        <li>Refunds apply to subscription fees received by Raast to Raast ID 03480152906 (Tech Town Swat).</li>
      </ul>

      <h2>How to request a refund</h2>
      <p>
        Payments are received by <strong>Raast</strong>. To request a refund, open
        Subscriptions in your account, or contact us via the <a href="/support">Support</a> page with your
        receipt number or account email. Once approved, we send
        the refund back to the account you paid from within 5–10 business days.
      </p>

      <h2>After {REFUND_WINDOW_DAYS} days</h2>
      <p>
        Payments can&apos;t be refunded after the {REFUND_WINDOW_DAYS}-day window, except where the law requires it. Your
        subscription does not auto-renew — Pro access simply expires at the end of the period you paid for.
      </p>

      <h2>Cancelling your subscription</h2>
      <p>
        UCU Pro is sold as a one-time purchase per period (monthly or yearly). There is nothing to
        cancel — your Pro access automatically expires at the end of the period unless you purchase
        again.
      </p>

      <h2>Contact</h2>
      <p>
        Tech Town Swat — for help with a refund, reach us through the <a href="/support">Support</a> page.
      </p>
    </LegalLayout>
  );
}
