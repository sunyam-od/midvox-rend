/**
 * Public plan catalog.
 *
 * Keep this in sync with `bot/utils/plans.py`. The dashboard only displays
 * these values; the bot enforces the limits from the Python copy.
 */

export type PlanId = "free" | "pro" | "business";

export type PlanDefinition = {
  id: PlanId;
  name: string;
  priceMonthly: number;
  tagline: string;
  downloadsPerDay: number;
  channels: number;
  bestQuality: boolean;
  support: string;
  features: string[];
  highlighted?: boolean;
};

export const PLANS: PlanDefinition[] = [
  {
    id: "free",
    name: "Free",
    priceMonthly: 0,
    tagline: "Everything you need to try MidVox.",
    downloadsPerDay: 30,
    channels: 2,
    bestQuality: false,
    support: "Community support",
    features: [
      "YouTube Shorts and Instagram Reels",
      "Security, welcome, and role tools",
      "2 download channels",
      "30 downloads per day",
      "Community support",
    ],
  },
  {
    id: "pro",
    name: "Pro",
    priceMonthly: 9,
    tagline: "For active communities that share every day.",
    downloadsPerDay: 750,
    channels: 10,
    bestQuality: true,
    support: "Priority support",
    highlighted: true,
    features: [
      "Everything in Free",
      "750 downloads per day",
      "Up to 10 download channels",
      "Best available quality",
      "Priority support",
    ],
  },
  {
    id: "business",
    name: "Business",
    priceMonthly: 29,
    tagline: "For networks, studios, and large servers.",
    downloadsPerDay: 0,
    channels: 0,
    bestQuality: true,
    support: "Dedicated support",
    features: [
      "Everything in Pro",
      "Unlimited downloads",
      "Unlimited download channels",
      "Dedicated support",
      "Custom limits on request",
    ],
  },
];

export const PLAN_MAP: Record<PlanId, PlanDefinition> = PLANS.reduce(
  (accumulator, plan) => {
    accumulator[plan.id] = plan;
    return accumulator;
  },
  {} as Record<PlanId, PlanDefinition>,
);

export function normalizePlanId(value?: string | null): PlanId {
  const key = String(value || "").trim().toLowerCase();
  if (key === "pro" || key === "premium" || key === "plus" || key === "team") {
    return "pro";
  }
  if (key === "business" || key === "enterprise" || key === "ultimate") {
    return "business";
  }
  return "free";
}

export function planById(value?: string | null): PlanDefinition {
  return PLAN_MAP[normalizePlanId(value)];
}

export function isPaidPlan(value?: string | null): boolean {
  return normalizePlanId(value) !== "free";
}

export function formatPrice(plan: PlanDefinition): string {
  return plan.priceMonthly === 0 ? "$0" : `$${plan.priceMonthly}`;
}

export function formatLimit(value: number, unit: string): string {
  return value <= 0 ? `Unlimited ${unit}` : `${value.toLocaleString()} ${unit}`;
}
