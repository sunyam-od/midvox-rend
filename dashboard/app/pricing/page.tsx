import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  Check,
  CreditCard,
  HelpCircle,
  ShieldCheck,
  Sparkles,
  Zap,
} from "lucide-react";
import { BRAND_NAME } from "@/lib/brand";
import { PLANS, formatLimit, formatPrice } from "@/lib/plans";

export const metadata: Metadata = {
  title: `Pricing — ${BRAND_NAME}`,
  description: `Simple plans for ${BRAND_NAME}: start free, then raise your daily download limit and watch channels with Pro or Business.`,
};

const FAQ = [
  {
    question: "What counts as a download?",
    answer:
      "Each media link the bot successfully claims in a watch channel counts once. The counter is per server and resets at 00:00 UTC every day.",
  },
  {
    question: "What happens when the free limit is reached?",
    answer:
      "The bot pauses media downloads for that server until the next reset. Every other feature keeps working. Pro raises the limit to 750 downloads per day and Business removes it.",
  },
  {
    question: "Can I change plans later?",
    answer:
      "Yes. Open the billing page from the dashboard to upgrade, downgrade, or cancel. Stripe handles the proration and sends invoices by email.",
  },
  {
    question: "Do you offer refunds?",
    answer:
      "Subscriptions can be cancelled at any time and stay active until the end of the paid period. See the refund policy for the details.",
  },
];

export default function PricingPage() {
  return (
    <div className="panel-shell min-h-screen">
      <header className="panel-topbar sticky top-0 z-30">
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-4 px-5 sm:px-8">
          <Link
            href="/"
            className="flex items-center gap-2.5"
            aria-label={`${BRAND_NAME} homepage`}
          >
            <span className="panel-brand-mark">m</span>
            <span className="panel-brand-name text-sm font-bold">
              {BRAND_NAME}
            </span>
          </Link>
          <div className="flex items-center gap-2">
            <Link
              href="/dashboard/billing"
              className="hidden h-9 items-center rounded-full border border-[var(--panel-line)] bg-[var(--panel-paper)] px-4 text-xs font-semibold text-[var(--panel-ink)] transition-colors hover:border-[var(--panel-accent)] sm:inline-flex"
            >
              Manage billing
            </Link>
            <Link
              href="/api/invite"
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[var(--panel-accent)] px-4 text-xs font-semibold text-[#171A12] transition-colors hover:opacity-90"
            >
              Add to Discord
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl px-5 py-12 sm:px-8 sm:py-16">
        <div className="mx-auto max-w-2xl text-center">
          <p className="inline-flex items-center gap-1.5 rounded-full border border-[var(--panel-line)] bg-[var(--panel-raised)] px-3 py-1 text-[11px] font-semibold uppercase tracking-wide text-[var(--panel-accent-deep)]">
            <Sparkles className="h-3 w-3" />
            Pricing
          </p>
          <h1 className="mt-4 text-3xl font-semibold tracking-tight text-[var(--panel-ink)] sm:text-4xl">
            Start free. Upgrade when your community grows.
          </h1>
          <p className="mt-3 text-sm leading-6 text-[var(--panel-muted)]">
            Every server has its own plan and its own daily download counter.
            No per-member fees, no surprise overages, cancel any time.
          </p>
        </div>

        <div className="mt-10 grid grid-cols-1 gap-4 md:grid-cols-3">
          {PLANS.map((plan) => (
            <article
              key={plan.id}
              className={`panel-surface relative flex flex-col rounded-2xl p-6 ${
                plan.highlighted ? "border-[var(--panel-accent)]" : ""
              }`}
            >
              {plan.highlighted && (
                <span className="absolute right-5 top-5 rounded-full bg-[var(--panel-accent)] px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-[#171A12]">
                  Most popular
                </span>
              )}
              <h2 className="text-sm font-semibold text-[var(--panel-ink)]">
                {plan.name}
              </h2>
              <p className="mt-3 flex items-baseline gap-1.5">
                <span className="text-3xl font-semibold tracking-tight text-[var(--panel-ink)]">
                  {formatPrice(plan)}
                </span>
                <span className="text-xs font-medium text-[var(--panel-muted)]">
                  / month
                </span>
              </p>
              <p className="mt-2 text-xs leading-5 text-[var(--panel-muted)]">
                {plan.tagline}
              </p>
              <ul className="mt-5 space-y-2.5">
                {plan.features.map((feature) => (
                  <li
                    key={feature}
                    className="flex items-start gap-2 text-xs leading-5 text-[var(--panel-muted)]"
                  >
                    <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" />
                    {feature}
                  </li>
                ))}
              </ul>
              <Link
                href={plan.id === "free" ? "/api/invite" : "/dashboard/billing"}
                className={`mt-6 inline-flex h-10 items-center justify-center gap-2 rounded-full text-[13px] font-semibold transition-colors ${
                  plan.highlighted
                    ? "bg-primary-light text-[#171A12] hover:bg-[#BACF7F]"
                    : "border border-[var(--panel-line)] bg-[var(--panel-raised)] text-[var(--panel-ink)] hover:border-[var(--panel-accent)]"
                }`}
              >
                {plan.id === "free" ? "Add for free" : `Choose ${plan.name}`}
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </article>
          ))}
        </div>

        <section className="mt-12">
          <h2 className="text-lg font-semibold text-[var(--panel-ink)]">
            Plan limits at a glance
          </h2>
          <div className="panel-surface mt-3 overflow-x-auto rounded-2xl">
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead>
                <tr className="border-b border-[var(--panel-line)] text-[11px] uppercase tracking-wide text-[var(--panel-faint)]">
                  <th className="px-5 py-3 font-semibold">Feature</th>
                  {PLANS.map((plan) => (
                    <th key={plan.id} className="px-4 py-3 font-semibold">
                      {plan.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--panel-line)]">
                <tr>
                  <td className="px-5 py-3 text-[13px] text-[var(--panel-muted)]">
                    Downloads per day
                  </td>
                  {PLANS.map((plan) => (
                    <td
                      key={plan.id}
                      className="px-4 py-3 text-[13px] font-medium text-[var(--panel-ink)]"
                    >
                      {formatLimit(plan.downloadsPerDay, "downloads")}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="px-5 py-3 text-[13px] text-[var(--panel-muted)]">
                    Watch channels
                  </td>
                  {PLANS.map((plan) => (
                    <td
                      key={plan.id}
                      className="px-4 py-3 text-[13px] font-medium text-[var(--panel-ink)]"
                    >
                      {formatLimit(plan.channels, "channels")}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="px-5 py-3 text-[13px] text-[var(--panel-muted)]">
                    Best available quality
                  </td>
                  {PLANS.map((plan) => (
                    <td
                      key={plan.id}
                      className="px-4 py-3 text-[13px] font-medium text-[var(--panel-ink)]"
                    >
                      {plan.bestQuality ? "Included" : "Standard"}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="px-5 py-3 text-[13px] text-[var(--panel-muted)]">
                    Support
                  </td>
                  {PLANS.map((plan) => (
                    <td
                      key={plan.id}
                      className="px-4 py-3 text-[13px] font-medium text-[var(--panel-ink)]"
                    >
                      {plan.support}
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <section className="mt-12 grid grid-cols-1 gap-4 lg:grid-cols-3">
          <div className="panel-surface rounded-2xl p-5">
            <Zap className="h-4 w-4 text-[var(--panel-accent-deep)]" />
            <h3 className="mt-3 text-[13px] font-semibold text-[var(--panel-ink)]">
              Billing on your terms
            </h3>
            <p className="mt-1 text-xs leading-5 text-[var(--panel-muted)]">
              Change or cancel from the dashboard at any time. Stripe sends
              receipts and invoices to your email.
            </p>
          </div>
          <div className="panel-surface rounded-2xl p-5">
            <ShieldCheck className="h-4 w-4 text-[var(--panel-accent-deep)]" />
            <h3 className="mt-3 text-[13px] font-semibold text-[var(--panel-ink)]">
              Free stays useful
            </h3>
            <p className="mt-1 text-xs leading-5 text-[var(--panel-muted)]">
              Security, welcome, roles, tickets, and logging are available on
              every plan. Downloads simply reset each day.
            </p>
          </div>
          <div className="panel-surface rounded-2xl p-5">
            <CreditCard className="h-4 w-4 text-[var(--panel-accent-deep)]" />
            <h3 className="mt-3 text-[13px] font-semibold text-[var(--panel-ink)]">
              Payments by Stripe
            </h3>
            <p className="mt-1 text-xs leading-5 text-[var(--panel-muted)]">
              Card details never touch our servers. See the{" "}
              <Link
                href="/refunds"
                className="underline hover:text-[var(--panel-ink)]"
              >
                refund policy
              </Link>{" "}
              for cancellations.
            </p>
          </div>
        </section>

        <section className="mt-12">
          <h2 className="flex items-center gap-2 text-lg font-semibold text-[var(--panel-ink)]">
            <HelpCircle className="h-4 w-4 text-[var(--panel-accent-deep)]" />
            Frequently asked questions
          </h2>
          <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
            {FAQ.map((item) => (
              <div key={item.question} className="panel-surface rounded-2xl p-5">
                <h3 className="text-[13px] font-semibold text-[var(--panel-ink)]">
                  {item.question}
                </h3>
                <p className="mt-1.5 text-xs leading-5 text-[var(--panel-muted)]">
                  {item.answer}
                </p>
              </div>
            ))}
          </div>
        </section>
      </main>

      <footer className="border-t border-[var(--panel-line)]">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-3 px-5 py-6 text-xs text-[var(--panel-faint)] sm:flex-row sm:items-center sm:justify-between sm:px-8">
          <p>
            © {new Date().getFullYear()} {BRAND_NAME}
          </p>
          <div className="flex flex-wrap items-center gap-4">
            <Link href="/docs" className="hover:text-[var(--panel-ink)]">
              Docs
            </Link>
            <Link href="/refunds" className="hover:text-[var(--panel-ink)]">
              Refunds
            </Link>
            <Link href="/cookies" className="hover:text-[var(--panel-ink)]">
              Cookies
            </Link>
            <Link href="/dmca" className="hover:text-[var(--panel-ink)]">
              DMCA
            </Link>
            <Link href="/privacy" className="hover:text-[var(--panel-ink)]">
              Privacy
            </Link>
            <Link href="/terms" className="hover:text-[var(--panel-ink)]">
              Terms
            </Link>
            <Link href="/contact" className="hover:text-[var(--panel-ink)]">
              Contact
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
