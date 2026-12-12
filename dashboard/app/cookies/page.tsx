import type { Metadata } from "next";
import { Cookie, CreditCard, Database, Eye, Settings2, ShieldCheck } from "lucide-react";
import { LegalPage } from "@/components/public/legal-page";
import { BRAND_NAME } from "@/lib/brand";

export const metadata: Metadata = {
  title: `Cookies — ${BRAND_NAME}`,
  description: `The small number of cookies and local storage keys ${BRAND_NAME} uses, and why.`,
};

export default function CookiesPage() {
  return (
    <LegalPage
      eyebrow="Cookies"
      title="Cookie notice"
      intro={`${BRAND_NAME} keeps cookies to a minimum. This page lists what is stored in your browser and what each item is for.`}
      updated="12 December 2026"
      sections={[
        {
          title: "Essential sign-in cookies",
          icon: Cookie,
          body: [
            "When you sign in with Discord, NextAuth stores a signed, HTTP-only session cookie. It lets the dashboard know who you are and keeps you signed in between pages.",
            "A short-lived security cookie is used during the OAuth callback to prevent cross-site request forgery. Signing out clears the session cookie.",
          ],
        },
        {
          title: "Preferences",
          icon: Settings2,
          body: [
            "The public site remembers whether you chose light or dark mode using your browser's local storage. This value never leaves your device and is not used for advertising.",
          ],
        },
        {
          title: "No advertising or tracking cookies",
          icon: Eye,
          body: [
            `${BRAND_NAME} does not set advertising cookies, sell audience data, or run third-party behavioural tracking on the dashboard.`,
            "Server-side logs record basic request information so the service can be kept secure and available. Those logs are not used to build advertising profiles.",
          ],
        },
        {
          title: "Payments",
          icon: CreditCard,
          body: [
            "Checkout and the customer portal are hosted by Stripe. When you open one of those pages, Stripe may set its own cookies to keep the payment flow secure and to remember your session there.",
            "Stripe's use of cookies is described in Stripe's own privacy and cookie notices. Card details are entered on Stripe's pages, not on ours.",
          ],
        },
        {
          title: "Service data",
          icon: Database,
          body: [
            "Plan assignments, daily download counters, and billing event logs are stored on our servers, not in your browser. They are linked to a server ID and, for billing, to a Stripe customer ID.",
          ],
        },
        {
          title: "Managing cookies",
          icon: ShieldCheck,
          body: [
            "You can delete or block cookies in your browser settings. Blocking the essential sign-in cookie will prevent the dashboard from keeping you signed in.",
            "To end a session immediately, sign out of the dashboard and remove the app's access from your Discord account if you wish.",
          ],
        },
      ]}
    />
  );
}
