import type { Metadata } from "next";
import { CalendarClock, CircleAlert, CreditCard, ReceiptText, RefreshCw, ShieldCheck } from "lucide-react";
import { LegalPage } from "@/components/public/legal-page";
import { BRAND_NAME } from "@/lib/brand";

export const metadata: Metadata = {
  title: `Refund policy — ${BRAND_NAME}`,
  description: `How cancellations, renewals, and refunds work for ${BRAND_NAME} plans.`,
};

export default function RefundsPage() {
  return (
    <LegalPage
      eyebrow="Refunds"
      title="Refund policy"
      intro={`This page explains how paid ${BRAND_NAME} plans renew, how to cancel, and when a refund is available.`}
      updated="12 December 2026"
      sections={[
        {
          title: "Subscriptions renew monthly",
          icon: CalendarClock,
          body: [
            "Pro and Business are monthly subscriptions. They renew automatically on the same day each month until you cancel.",
            "The billing page in the dashboard shows the current plan, status, and renewal date for each server. Stripe emails a receipt for every successful charge.",
          ],
        },
        {
          title: "Cancelling",
          icon: RefreshCw,
          body: [
            "You can cancel at any time from the dashboard billing page or the Stripe customer portal. Cancelling stops future charges and keeps the paid limits active until the end of the current billing period.",
            "After the period ends, the server moves to the free plan. Existing settings and watch channels are kept; only new channels above the free limit are blocked.",
          ],
        },
        {
          title: "When we refund",
          icon: CreditCard,
          body: [
            "If you were charged in error, charged twice, or could not use the paid features because of a fault on our side, contact us and we will review the charge. Valid requests are refunded to the original payment method.",
            "As a goodwill policy, a first subscription charge may be refunded if you ask within 14 days of the charge and the server has used only a small part of the paid allowance. Renewal charges are generally not refunded after the period has started.",
            "We may decline refunds where there is evidence of abuse, chargebacks filed without contacting us first, or use that breaks the terms of service.",
          ],
        },
        {
          title: "Failed payments",
          icon: CircleAlert,
          body: [
            "If a renewal payment fails, Stripe retries the charge and notifies you by email. While a payment is unresolved, the server may be limited to the free plan.",
            "Updating the payment method in the customer portal restores the plan once Stripe confirms the charge.",
          ],
        },
        {
          title: "How to request a refund",
          icon: ReceiptText,
          body: [
            "Contact us from the Discord server where you use the bot, or use the contact page. Include the server name, the approximate charge date, and the email address on the Stripe receipt.",
            "We aim to answer billing requests within a few business days. Approved refunds are issued through Stripe and can take 5–10 business days to appear on your statement.",
          ],
        },
        {
          title: "Your statutory rights",
          icon: ShieldCheck,
          body: [
            "This policy does not limit rights you have under mandatory consumer law in your country. Where those rights give you a stronger refund right, that right applies.",
          ],
        },
      ]}
    />
  );
}
