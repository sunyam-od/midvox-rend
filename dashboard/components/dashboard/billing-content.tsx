"use client";

import React, { useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowUpRight,
  Check,
  CreditCard,
  Crown,
  ExternalLink,
  Gauge,
  Server,
  Sparkles,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { api } from "@/lib/api";
import { PLANS, formatLimit, formatPrice, planById } from "@/lib/plans";
import type { GuildBilling } from "@/types/api";

export type BillingServer = {
  id: string;
  name: string;
  icon_url: string | null;
  member_count: number;
  owner_id: string;
  plan: string;
  billing: GuildBilling;
};

type BillingContentProps = {
  servers: BillingServer[];
  isOwner: boolean;
  stripeEnabled: boolean;
  initialGuildId?: string;
  checkoutStatus?: string;
};

function usagePercent(billing: GuildBilling): number {
  if (!billing.downloads_limit || billing.downloads_limit <= 0) return 0;
  return Math.min(
    100,
    Math.round((billing.downloads_today / billing.downloads_limit) * 100),
  );
}

export function BillingContent({
  servers,
  isOwner,
  stripeEnabled,
  initialGuildId,
  checkoutStatus,
}: BillingContentProps) {
  const initial =
    servers.find((server) => server.id === initialGuildId) || servers[0];
  const [selectedId, setSelectedId] = useState(initial?.id || "");
  const [rows, setRows] = useState<BillingServer[]>(servers);
  const [busy, setBusy] = useState(false);

  const selected = useMemo(
    () => rows.find((server) => server.id === selectedId) || rows[0],
    [rows, selectedId],
  );
  const billing = selected?.billing;
  const currentPlan = planById(billing?.plan);

  const updateRow = (next: GuildBilling) => {
    setRows((current) =>
      current.map((row) =>
        row.id === next.guild_id
          ? { ...row, plan: next.plan, billing: next }
          : row,
      ),
    );
  };

  const startCheckout = async (plan: string) => {
    if (!selected) return;
    setBusy(true);
    try {
      const response = await fetch("/api/stripe/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ guildId: selected.id, plan }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || !payload.url) {
        throw new Error(payload.detail || "Checkout is not available yet.");
      }
      window.location.href = payload.url as string;
    } catch (error: any) {
      toast.error(error?.message || "Could not start checkout");
      setBusy(false);
    }
  };

  const openPortal = async () => {
    if (!selected) return;
    setBusy(true);
    try {
      const response = await fetch("/api/stripe/portal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ guildId: selected.id }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || !payload.url) {
        throw new Error(payload.detail || "Billing portal is not available.");
      }
      window.location.href = payload.url as string;
    } catch (error: any) {
      toast.error(error?.message || "Could not open the billing portal");
      setBusy(false);
    }
  };

  const grantPlan = async (plan: string) => {
    if (!selected) return;
    setBusy(true);
    try {
      const next = await api.updateGuildBilling(selected.id, { plan });
      updateRow(next);
      toast.success(`Server plan set to ${planById(next.plan).name}`);
    } catch (error: any) {
      toast.error(error?.message || "Could not update the plan");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="flex items-center gap-1.5 text-xs font-medium text-[var(--panel-accent-deep)]">
            <CreditCard className="h-3.5 w-3.5" />
            Billing
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-[var(--panel-ink)] sm:text-[28px]">
            Plans &amp; usage
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-[var(--panel-muted)]">
            Every server has its own plan and daily download counter. Limits
            reset at 00:00 UTC.
          </p>
        </div>
        {selected && (
          <div className="flex items-center gap-2 rounded-full border border-[var(--panel-line)] bg-[var(--panel-paper)] px-3 py-1.5">
            <Server className="h-4 w-4 text-[var(--panel-faint)]" />
            <select
              value={selected.id}
              onChange={(event) => setSelectedId(event.target.value)}
              className="max-w-[240px] bg-transparent text-[13px] font-semibold text-[var(--panel-ink)] outline-none"
              aria-label="Choose a server"
            >
              {rows.map((server) => (
                <option key={server.id} value={server.id}>
                  {server.name}
                </option>
              ))}
            </select>
          </div>
        )}
      </header>

      {checkoutStatus === "success" && (
        <div className="flex items-start gap-3 rounded-2xl border border-emerald-500/25 bg-emerald-500/10 px-4 py-3.5">
          <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
          <div>
            <p className="text-[13px] font-semibold text-[var(--panel-ink)]">
              Checkout complete
            </p>
            <p className="mt-0.5 text-xs leading-5 text-[var(--panel-muted)]">
              Stripe is confirming the subscription. Your plan updates as soon
              as the webhook arrives.
            </p>
          </div>
        </div>
      )}

      {rows.length === 0 ? (
        <div className="panel-surface flex flex-col items-center justify-center rounded-2xl px-6 py-12 text-center">
          <CreditCard className="h-6 w-6 text-[var(--panel-faint)]" />
          <h2 className="mt-3 text-base font-semibold text-[var(--panel-ink)]">
            No server to bill yet
          </h2>
          <p className="mt-1.5 max-w-sm text-sm leading-6 text-[var(--panel-muted)]">
            Add MidVox to a server you manage, then come back to choose a plan.
          </p>
          <a
            href="/api/invite"
            className="mt-5 inline-flex h-10 items-center gap-2 rounded-full bg-primary-light px-5 text-[13px] font-semibold text-[#171A12] hover:bg-[#BACF7F]"
          >
            Add MidVox
            <ArrowUpRight className="h-4 w-4" />
          </a>
        </div>
      ) : (
        <>
          {selected && billing && (
            <section className="panel-surface overflow-hidden rounded-2xl">
              <div className="flex flex-col gap-4 border-b border-[var(--panel-line)] p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
                <div className="flex min-w-0 items-center gap-3">
                  {selected.icon_url ? (
                    <Image
                      src={selected.icon_url}
                      alt=""
                      width={44}
                      height={44}
                      className="h-11 w-11 rounded-xl border border-[var(--panel-line)]"
                    />
                  ) : (
                    <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--panel-accent)] text-sm font-bold text-[#171A12]">
                      {selected.name.charAt(0)}
                    </span>
                  )}
                  <div className="min-w-0">
                    <h2 className="truncate text-base font-semibold text-[var(--panel-ink)]">
                      {selected.name}
                    </h2>
                    <p className="mt-0.5 flex items-center gap-1.5 text-xs text-[var(--panel-muted)]">
                      <Users className="h-3 w-3" />
                      {selected.member_count.toLocaleString()} members
                      <span className="text-[var(--panel-faint)]">·</span>
                      <span className="font-semibold text-[var(--panel-accent-deep)]">
                        {currentPlan.name} plan
                      </span>
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {billing.source === "stripe" && stripeEnabled && (
                    <button
                      type="button"
                      onClick={openPortal}
                      disabled={busy}
                      className="inline-flex h-10 items-center gap-2 rounded-full border border-[var(--panel-line)] bg-[var(--panel-paper)] px-4 text-[13px] font-semibold text-[var(--panel-muted)] hover:text-[var(--panel-ink)] disabled:opacity-60"
                    >
                      <ExternalLink className="h-4 w-4" />
                      Manage billing
                    </button>
                  )}
                  {currentPlan.id === "free" && (
                    <button
                      type="button"
                      onClick={() => startCheckout("pro")}
                      disabled={busy || !stripeEnabled}
                      className="inline-flex h-10 items-center gap-2 rounded-full bg-primary-light px-5 text-[13px] font-semibold text-[#171A12] hover:bg-[#BACF7F] disabled:opacity-60"
                    >
                      <Sparkles className="h-4 w-4" />
                      Upgrade to Pro
                    </button>
                  )}
                  {currentPlan.id === "pro" && (
                    <button
                      type="button"
                      onClick={() => startCheckout("business")}
                      disabled={busy || !stripeEnabled}
                      className="inline-flex h-10 items-center gap-2 rounded-full bg-primary-light px-5 text-[13px] font-semibold text-[#171A12] hover:bg-[#BACF7F] disabled:opacity-60"
                    >
                      <Crown className="h-4 w-4" />
                      Upgrade to Business
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 p-5 sm:grid-cols-3 sm:p-6">
                <div className="rounded-xl border border-[var(--panel-line)] bg-[var(--panel-raised)] p-4">
                  <p className="flex items-center gap-1.5 text-xs font-medium text-[var(--panel-muted)]">
                    <Gauge className="h-3.5 w-3.5" />
                    Downloads today
                  </p>
                  <p className="mt-2 text-xl font-semibold tabular-nums text-[var(--panel-ink)]">
                    {billing.downloads_today.toLocaleString()}
                    <span className="text-sm font-medium text-[var(--panel-muted)]">
                      {billing.downloads_limit > 0
                        ? ` / ${billing.downloads_limit.toLocaleString()}`
                        : " / unlimited"}
                    </span>
                  </p>
                  {billing.downloads_limit > 0 && (
                    <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-[var(--panel-line)]">
                      <div
                        className="h-full rounded-full bg-[var(--panel-accent-deep)]"
                        style={{ width: `${usagePercent(billing)}%` }}
                      />
                    </div>
                  )}
                </div>

                <div className="rounded-xl border border-[var(--panel-line)] bg-[var(--panel-raised)] p-4">
                  <p className="text-xs font-medium text-[var(--panel-muted)]">
                    Watch channels
                  </p>
                  <p className="mt-2 text-xl font-semibold tabular-nums text-[var(--panel-ink)]">
                    {formatLimit(billing.channels_limit, "channels")}
                  </p>
                </div>

                <div className="rounded-xl border border-[var(--panel-line)] bg-[var(--panel-raised)] p-4">
                  <p className="text-xs font-medium text-[var(--panel-muted)]">
                    Status
                  </p>
                  <p className="mt-2 text-sm font-semibold capitalize text-[var(--panel-ink)]">
                    {billing.status}
                  </p>
                  <p className="mt-1 text-xs text-[var(--panel-muted)]">
                    {billing.current_period_end
                      ? `Renews ${new Date(
                          billing.current_period_end,
                        ).toLocaleDateString()}`
                      : billing.source === "stripe"
                        ? "Managed by Stripe"
                        : "No renewal date"}
                  </p>
                </div>
              </div>

              {!stripeEnabled && (
                <p className="border-t border-[var(--panel-line)] px-5 py-3 text-xs leading-5 text-[var(--panel-muted)] sm:px-6">
                  Online checkout is not enabled on this deployment yet.{" "}
                  {isOwner
                    ? "Use the owner controls below to assign a plan manually."
                    : "Ask the bot owner to enable billing or assign a plan."}
                </p>
              )}
            </section>
          )}

          {isOwner && selected && (
            <section className="panel-surface rounded-2xl p-5 sm:p-6">
              <div className="flex items-center gap-2">
                <Crown className="h-4 w-4 text-amber-500" />
                <h2 className="text-[15px] font-semibold text-[var(--panel-ink)]">
                  Owner controls
                </h2>
              </div>
              <p className="mt-1 text-xs text-[var(--panel-muted)]">
                Grant or reset this server&apos;s plan without a payment
                provider. Changes take effect immediately.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                {PLANS.map((plan) => (
                  <button
                    key={plan.id}
                    type="button"
                    onClick={() => grantPlan(plan.id)}
                    disabled={busy || currentPlan.id === plan.id}
                    className={cn(
                      "inline-flex h-9 items-center gap-1.5 rounded-full border px-4 text-xs font-semibold transition-colors disabled:opacity-60",
                      currentPlan.id === plan.id
                        ? "border-[var(--panel-accent-deep)] bg-[var(--panel-accent-deep)] text-white"
                        : "border-[var(--panel-line)] bg-[var(--panel-raised)] text-[var(--panel-muted)] hover:text-[var(--panel-ink)]",
                    )}
                  >
                    {currentPlan.id === plan.id ? "Current" : plan.name}
                  </button>
                ))}
              </div>
            </section>
          )}

          <section className="space-y-3">
            <div>
              <h2 className="text-[15px] font-semibold text-[var(--panel-ink)]">
                Compare plans
              </h2>
              <p className="mt-1 text-xs text-[var(--panel-muted)]">
                One plan per server. Cancel or change any time.
              </p>
            </div>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              {PLANS.map((plan) => {
                const active = currentPlan.id === plan.id;
                return (
                  <div
                    key={plan.id}
                    className={cn(
                      "panel-surface relative flex flex-col rounded-2xl p-5",
                      plan.highlighted && "border-[var(--panel-accent)]",
                    )}
                  >
                    {plan.highlighted && (
                      <span className="absolute right-4 top-4 rounded-full bg-[var(--panel-accent)] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#171A12]">
                        Popular
                      </span>
                    )}
                    <p className="text-[13px] font-semibold text-[var(--panel-ink)]">
                      {plan.name}
                    </p>
                    <p className="mt-2 text-2xl font-semibold text-[var(--panel-ink)]">
                      {formatPrice(plan)}
                      <span className="text-xs font-medium text-[var(--panel-muted)]">
                        /mo
                      </span>
                    </p>
                    <p className="mt-1 text-xs leading-5 text-[var(--panel-muted)]">
                      {plan.tagline}
                    </p>
                    <ul className="mt-4 space-y-2">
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
                    <div className="mt-5">
                      {active ? (
                        <span className="flex h-9 items-center justify-center rounded-full border border-[var(--panel-accent-deep)] text-xs font-semibold text-[var(--panel-accent-deep)]">
                          Current plan
                        </span>
                      ) : plan.id === "free" ? (
                        <button
                          type="button"
                          onClick={() => grantPlan("free")}
                          disabled={busy || !isOwner}
                          className="flex h-9 w-full items-center justify-center rounded-full border border-[var(--panel-line)] text-xs font-semibold text-[var(--panel-muted)] hover:text-[var(--panel-ink)] disabled:opacity-50"
                        >
                          {isOwner ? "Reset to Free" : "Free plan"}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => startCheckout(plan.id)}
                          disabled={busy || !stripeEnabled}
                          className="flex h-9 w-full items-center justify-center gap-1.5 rounded-full bg-primary-light text-xs font-semibold text-[#171A12] hover:bg-[#BACF7F] disabled:opacity-50"
                        >
                          <Sparkles className="h-3.5 w-3.5" />
                          Choose {plan.name}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <p className="text-xs leading-5 text-[var(--panel-faint)]">
            Payments are processed by Stripe. Read the{" "}
            <Link href="/refunds" className="underline hover:text-[var(--panel-ink)]">
              refund policy
            </Link>{" "}
            and{" "}
            <Link href="/terms" className="underline hover:text-[var(--panel-ink)]">
              terms of service
            </Link>
            .
          </p>
        </>
      )}
    </div>
  );
}
