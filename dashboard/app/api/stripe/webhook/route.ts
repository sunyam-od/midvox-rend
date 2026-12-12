import { NextRequest, NextResponse } from "next/server";
import { planForPrice, stripeWebhookSecret, verifyStripeSignature } from "@/lib/stripe";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const API_URL = (
  process.env.API_INTERNAL_URL || "http://127.0.0.1:5001/api/v1"
).replace(/\/+$/, "");
const API_KEY = process.env.DASHBOARD_API_KEY?.trim();

type StripeSubscription = {
  id: string;
  status?: string;
  customer?: string | { id?: string };
  current_period_end?: number;
  cancel_at_period_end?: boolean;
  metadata?: Record<string, string | undefined>;
  items?: { data?: Array<{ price?: { id?: string } }> };
};

type StripeEvent = {
  id: string;
  type: string;
  data?: { object?: StripeSubscription & { metadata?: Record<string, string | undefined> } };
};

function customerId(value: StripeSubscription["customer"]): string | null {
  if (!value) return null;
  return typeof value === "string" ? value : value.id || null;
}

async function forwardEvent(payload: {
  event_id: string;
  event_type: string;
  guild_id: string;
  plan: string;
  status: string;
  customer_id: string | null;
  subscription_id: string | null;
  current_period_end: string | null;
}): Promise<boolean> {
  if (!API_KEY) return false;
  try {
    const response = await fetch(`${API_URL}/billing/stripe/event`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${API_KEY}`,
      },
      body: JSON.stringify(payload),
      cache: "no-store",
    });
    if (!response.ok) {
      console.error(
        "Billing event forward failed:",
        response.status,
        await response.text().catch(() => ""),
      );
      return false;
    }
    return true;
  } catch (error) {
    console.error("Billing event forward error:", error);
    return false;
  }
}

export async function POST(request: NextRequest) {
  const secret = stripeWebhookSecret();
  if (!secret) {
    return NextResponse.json(
      { detail: "Stripe webhook is not configured." },
      { status: 503 },
    );
  }

  const rawBody = await request.text();
  const signature = request.headers.get("stripe-signature");
  if (!verifyStripeSignature(rawBody, signature, secret)) {
    return NextResponse.json({ detail: "Invalid signature." }, { status: 400 });
  }

  let event: StripeEvent;
  try {
    event = JSON.parse(rawBody) as StripeEvent;
  } catch {
    return NextResponse.json({ detail: "Invalid JSON." }, { status: 400 });
  }

  if (!event?.id || !event?.type) {
    return NextResponse.json({ detail: "Invalid event." }, { status: 400 });
  }

  if (
    event.type !== "customer.subscription.created" &&
    event.type !== "customer.subscription.updated" &&
    event.type !== "customer.subscription.deleted"
  ) {
    // Everything else is acknowledged so Stripe does not keep retrying.
    return NextResponse.json({ received: true, ignored: event.type });
  }

  const subscription = event.data?.object;
  if (!subscription) {
    return NextResponse.json({ received: true, ignored: "no subscription" });
  }

  const guildId = String(
    subscription.metadata?.guild_id || "",
  ).trim();
  if (!/^\d{10,25}$/.test(guildId)) {
    console.warn("Subscription without a guild id:", subscription.id);
    return NextResponse.json({ received: true, ignored: "no guild id" });
  }

  const deleted = event.type === "customer.subscription.deleted";
  const priceId = subscription.items?.data?.[0]?.price?.id || null;
  const plan = deleted
    ? "free"
    : planForPrice(priceId) || subscription.metadata?.plan || "free";
  const status = deleted
    ? "canceled"
    : String(subscription.status || "active").toLowerCase();
  const periodEnd =
    subscription.current_period_end && !deleted
      ? new Date(subscription.current_period_end * 1000).toISOString()
      : null;

  const applied = await forwardEvent({
    event_id: event.id,
    event_type: event.type,
    guild_id: guildId,
    plan,
    status,
    customer_id: customerId(subscription.customer),
    subscription_id: subscription.id || null,
    current_period_end: periodEnd,
  });

  if (!applied) {
    // Returning 500 makes Stripe retry; the bot's event log keeps it idempotent.
    return NextResponse.json(
      { detail: "Could not store the billing event." },
      { status: 500 },
    );
  }

  return NextResponse.json({ received: true, plan, status });
}
