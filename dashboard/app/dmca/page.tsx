import type { Metadata } from "next";
import { Copyright, FileWarning, Gavel, MailQuestion, ShieldCheck, UserX } from "lucide-react";
import { LegalPage } from "@/components/public/legal-page";
import { BRAND_NAME } from "@/lib/brand";

export const metadata: Metadata = {
  title: `DMCA — ${BRAND_NAME}`,
  description: `How to report copyright infringement involving content processed by ${BRAND_NAME}.`,
};

export default function DmcaPage() {
  return (
    <LegalPage
      eyebrow="Copyright"
      title="DMCA and copyright"
      intro={`${BRAND_NAME} respects copyright. This page explains how to report infringing material and how counter-notices are handled.`}
      updated="12 December 2026"
      sections={[
        {
          title: "What the service does",
          icon: Copyright,
          body: [
            `${BRAND_NAME} reposts media that members link in channels a server manager has configured. The bot does not host a public library and does not claim ownership of linked media.`,
            "Server managers are responsible for making sure they have the right to use the bot in their server and to process the links members share.",
          ],
        },
        {
          title: "Reporting infringement",
          icon: FileWarning,
          body: [
            "If you own a work and believe a server is using the bot to redistribute it without permission, send a notice that includes: your contact details, identification of the copyrighted work, the server and channel involved, and a statement that you have a good-faith belief the use is unauthorised.",
            "Include a statement, under penalty of perjury, that the information in your notice is accurate and that you are the copyright owner or authorised to act for them. Sign the notice.",
            "Send notices through the contact page. Incomplete notices may be returned so they can be completed.",
          ],
        },
        {
          title: "What happens next",
          icon: ShieldCheck,
          body: [
            "We review valid notices and may remove the bot from the server, disable the affected channel, or suspend related access while the report is investigated.",
            "We notify the server manager where possible and give them a chance to respond. Repeated infringement can lead to permanent removal from the service.",
          ],
        },
        {
          title: "Counter-notice",
          icon: Gavel,
          body: [
            "If your content was removed because of a mistake or misidentification, you may send a counter-notice with your contact details, identification of the removed material, and a statement consenting to the jurisdiction of the appropriate court.",
            "We may restore access if the original reporter does not pursue legal action within the time required by applicable law.",
          ],
        },
        {
          title: "Repeat infringers",
          icon: UserX,
          body: [
            "Accounts and servers that repeatedly receive valid infringement reports may be blocked from the service. We keep a record of reports so repeat behaviour can be identified.",
          ],
        },
        {
          title: "Questions",
          icon: MailQuestion,
          body: [
            "If you are unsure whether a notice is needed, contact us first. We would rather resolve a concern about a specific server than remove access unnecessarily.",
          ],
        },
      ]}
    />
  );
}
