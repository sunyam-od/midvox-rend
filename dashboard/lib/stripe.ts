import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Minimal Stripe REST client.
 *
 * The dashboard deliberately ships without the `stripe` npm package: the
 * Dockerfile runs `npm install` with no lockfile, so adding a dependency would
 * make every deploy larger and less predictable. These three calls cover
 * Checkout, the Customer Portal, and webhook signature checks.
 */

const STRIPE_API = "https://api.stripe.com/v1";

export type StripeSession = {
  id: string;
  url: string | null;
};

export function stripeSecret(): string {
  return process.env.STRIPE_SECRET_KEY?.trim() || "";
}

export function stripeWebhookSecret(): string {
  return process.env.STRIPE_WEBHOOK_SECRET?.trim() || "";
}

export function priceIdForPlan(plan: string): string | null {
  const key = String(plan || "").trim().toLowerCase();
  if (key === "pro") return process.env.STRIPE_PRICE_PRO?.trim() || null;
  if (key === "business") return process.env.STRIPE_PRICE_BUSINESS?.trim() || null;
  return null;
}

export function planForPrice(priceId?: string | null): "pro" | "business" | null {
  if (!priceId) return null;
  if (priceId === process.env.STRIPE_PRICE_PRO?.trim()) return "pro";
  if (priceId === process.env.STRIPE_PRICE_BUSINESS?.trim()) return "business";
  return null;
}

export function stripeConfigured(): boolean {
  return Boolean(
    stripeSecret() &&
      stripeWebhookSecret() &&
      process.env.STRIPE_PRICE_PRO?.trim() &&
      process.env.STRIPE_PRICE_BUSINESS?.trim(),
  );
}

async function stripeRequest<T>(
  path: string,
  params: Record<string, string | number | boolean | undefined>,
): Promise<T> {
  const secret = stripeSecret();
  if (!secret) throw new Error("Stripe is not configured on this deployment.");

  const body = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === "") continue;
    body.append(key, String(value));
  }

  const response = await fetch(`${STRIPE_API}${path}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${secret}`,
      "Content-Type": "application/x-www-form-urlencoded",
      "Stripe-Version": "2024-06-20",
    },
    body,
    cache: "no-store",
  });

  if (!response.ok) {
    let detail = "";
    try {
      const payload = (await response.json()) as { error?: { message?: string } };
      detail = payload?.error?.message || "";
    } catch {
      detail = await response.text().catch(() => "");
    }
    throw new Error(
      `Stripe ${path} failed (${response.status})${detail ? `: ${detail}` : ""}`,
    );
  }

  return (await response.json()) as T;
}

export async function createCheckoutSession(options: {
  guildId: string;
  plan: string;
  baseUrl: string;
  customerId?: string | null;
  customerEmail?: string | null;
}): Promise<StripeSession> {
  const price = priceIdForPlan(options.plan);
  if (!price) throw new Error(`No Stripe price configured for the ${options.plan} plan.`);

  const params: Record<string, string | number | boolean | undefined> = {
    mode: "subscription",
    "line_items[0][price]": price,
    "line_items[0][quantity]": 1,
    success_url: `${options.baseUrl}/dashboard/billing?guild=${options.guildId}&checkout=success`,
    cancel_url: `${options.baseUrl}/dashboard/billing?guild=${options.guildId}&checkout=cancelled`,
    client_reference_id: options.guildId,
    "metadata[guild_id]": options.guildId,
    "metadata[plan]": options.plan,
    "subscription_data[metadata][guild_id]": options.guildId,
    "subscription_data[metadata][plan]": options.plan,
    allow_promotion_codes: true,
  };
  if (options.customerId) params.customer = options.customerId;
  else if (options.customerEmail) params.customer_email = options.customerEmail;

  return stripeRequest<StripeSession>("/checkout/sessions", params);
}

export async function createPortalSession(options: {
  customerId: string;
  baseUrl: string;
  guildId: string;
}): Promise<StripeSession> {
  return stripeRequest<StripeSession>("/billing_portal/sessions", {
    customer: options.customerId,
    return_url: `${options.baseUrl}/dashboard/billing?guild=${options.guildId}`,
  });
}

/**
 * Verify a `Stripe-Signature` header against the raw request body.
 *
 * Stripe signs `<timestamp>.<payload>` with the webhook secret. The timestamp
 * check prevents replaying an old, valid signature.
 */
export function verifyStripeSignature(
  payload: string,
  signatureHeader: string | null,
  secret: string,
  toleranceSeconds = 300,
): boolean {
  if (!signatureHeader || !secret) return false;

  const parts = signatureHeader.split(",").reduce<Record<string, string[]>>(
    (accumulator, part) => {
      const [key, value] = part.split("=");
      if (!key || !value) return accumulator;
      (accumulator[key.trim()] ||= []).push(value.trim());
      return accumulator;
    },
    {},
  );

  const timestamp = parts.t?.[0];
  const signatures = parts.v1 || [];
  if (!timestamp || signatures.length === 0) return false;

  const age = Math.abs(Math.floor(Date.now() / 1000) - Number(timestamp));
  if (!Number.isFinite(age) || age > toleranceSeconds) return false;

  const expected = createHmac("sha256", secret)
    .update(`${timestamp}.${payload}`, "utf8")
    .digest();

  return signatures.some((signature) => {
    try {
      const received = Buffer.from(signature, "hex");
      return (
        received.length === expected.length &&
        timingSafeEqual(received, expected)
      );
    } catch {
      return false;
    }
  });
}
