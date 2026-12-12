import type { Metadata } from "next";
import { CreditCard } from "lucide-react";
import { api } from "@/lib/api";
import { requireDashboardAccess } from "@/lib/dashboard-access";
import { canManageGuild } from "@/lib/discord-access";
import {
  BillingContent,
  type BillingServer,
} from "@/components/dashboard/billing-content";
import { planById } from "@/lib/plans";
import type { GuildBilling, GuildSummary } from "@/types/api";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Plans & usage",
  description: "Review your plan, daily download usage, and watch channel limits.",
};

type BillingPageProps = {
  searchParams: { guild?: string; checkout?: string };
};

function stripeConfigured(): boolean {
  return Boolean(
    process.env.STRIPE_SECRET_KEY?.trim() &&
      process.env.STRIPE_WEBHOOK_SECRET?.trim() &&
      process.env.STRIPE_PRICE_PRO?.trim() &&
      process.env.STRIPE_PRICE_BUSINESS?.trim(),
  );
}

function fallbackBilling(guild: GuildSummary): GuildBilling {
  const plan = planById(guild.plan);
  return {
    guild_id: String(guild.id),
    plan: plan.id,
    plan_name: plan.name,
    price_monthly: plan.priceMonthly,
    status: "active",
    source: "free",
    downloads_today: 0,
    downloads_limit: plan.downloadsPerDay,
    downloads_remaining: null,
    channels_limit: plan.channels,
    best_quality: plan.bestQuality,
    stripe_customer_id: null,
    stripe_subscription_id: null,
    current_period_end: null,
    updated_at: null,
  };
}

export default async function BillingPage({ searchParams }: BillingPageProps) {
  const { guilds: discordGuilds, isOwner } = await requireDashboardAccess();

  const manageable = new Set(
    discordGuilds.filter(canManageGuild).map((guild) => guild.id),
  );

  let guilds: GuildSummary[] = [];
  try {
    const allGuilds = await api.listGuilds();
    guilds = isOwner
      ? [...allGuilds].sort((a, b) => b.member_count - a.member_count)
      : allGuilds.filter((guild) => manageable.has(String(guild.id)));
  } catch (error) {
    console.error("Failed to load guilds for billing:", error);
  }

  const servers: BillingServer[] = await Promise.all(
    guilds.map(async (guild) => {
      let billing: GuildBilling;
      try {
        billing = await api.getGuildBilling(String(guild.id));
      } catch (error) {
        console.error(`Failed to load billing for ${guild.id}:`, error);
        billing = fallbackBilling(guild);
      }
      return {
        id: String(guild.id),
        name: guild.name,
        icon_url: guild.icon_url,
        member_count: guild.member_count,
        owner_id: guild.owner_id,
        plan: billing.plan,
        billing,
      };
    }),
  );

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 text-xs font-medium text-[var(--panel-muted)]">
        <CreditCard className="h-3.5 w-3.5" />
        Billing
      </div>
      <BillingContent
        servers={servers}
        isOwner={isOwner}
        stripeEnabled={stripeConfigured()}
        initialGuildId={searchParams.guild}
        checkoutStatus={searchParams.checkout}
      />
    </div>
  );
}
