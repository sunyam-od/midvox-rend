import type { Metadata } from "next";
import { CreditCard, LifeBuoy, Lock, MailQuestion, ShieldAlert, Users } from "lucide-react";
import { LegalPage } from "@/components/public/legal-page";
import { BRAND_NAME } from "@/lib/brand";

export const metadata: Metadata = {
  title: `Contact — ${BRAND_NAME}`,
  description: `How to reach the ${BRAND_NAME} team about support, billing, privacy, or abuse.`,
};

export default function ContactPage() {
  const supportUrl = (process.env.SUPPORT_URL || "").trim();

  return (
    <LegalPage
      eyebrow="Contact"
      title="Contact us"
      intro={`Questions, billing requests, privacy enquiries, and abuse reports all reach the same small team. Here is the fastest route for each.`}
      updated="12 December 2026"
      sections={[
        {
          title: "Support",
          icon: LifeBuoy,
          body: [
            "For help with a command, a dashboard setting, or a download that did not work, ask in the Discord server where you use the bot. Include the server name and what you expected to happen.",
            supportUrl
              ? `You can also use the support link published by this deployment: ${supportUrl}`
              : "The bot owner can publish a support link for this deployment. Until then, use the Discord server where you added the bot.",
          ],
        },
        {
          title: "Billing and refunds",
          icon: CreditCard,
          body: [
            "For plan changes, invoices, or refunds, include the server name, the email address on the Stripe receipt, and the approximate charge date.",
            "You can also manage or cancel a subscription yourself from the billing page in the dashboard. See the refund policy for the review process.",
          ],
        },
        {
          title: "Privacy requests",
          icon: Lock,
          body: [
            "To request a copy or deletion of server data, contact us and tell us which server you manage. We may ask you to prove you have Manage Server permission before acting.",
            "Bot-owner session data can only be managed by the bot owner from the restricted login screens.",
          ],
        },
        {
          title: "Abuse and copyright",
          icon: ShieldAlert,
          body: [
            "Report raids, malicious links, or attempts to break the service as soon as you can. Include server IDs and message links where possible.",
            "Copyright reports should follow the DMCA page so they contain everything needed for review.",
          ],
        },
        {
          title: "Server owners",
          icon: Users,
          body: [
            "If you own the server and want to change who can manage it, update your Discord roles first. Dashboard access follows the Manage Server and Administrator permissions Discord reports.",
          ],
        },
        {
          title: "Response times",
          icon: MailQuestion,
          body: [
            "We aim to answer within a few business days. Security and abuse reports are prioritised over general questions.",
            "For urgent payment problems, include the word “billing” in your message so it is routed correctly.",
          ],
        },
      ]}
    />
  );
}
