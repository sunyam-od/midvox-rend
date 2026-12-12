import { NextRequest, NextResponse } from "next/server";
import { getToken } from "next-auth/jwt";
import { api } from "@/lib/api";
import { isBotOwner } from "@/lib/admin";
import { canManageGuild, fetchUserGuilds } from "@/lib/discord-access";
import { createCheckoutSession, priceIdForPlan, stripeConfigured } from "@/lib/stripe";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function jsonError(detail: string, status: number) {
  return NextResponse.json({ detail }, { status });
}

export async function POST(request: NextRequest) {
  if (!stripeConfigured()) {
    return jsonError(
      "Online checkout is not enabled on this deployment. Ask the bot owner to assign a plan.",
      503,
    );
  }

  const token = await getToken({
    req: request,
    secret: process.env.NEXTAUTH_SECRET,
    secureCookie: process.env.NODE_ENV === "production",
  });
  if (!token?.sub) return jsonError("Sign in to continue", 401);

  let body: { guildId?: string; plan?: string };
  try {
    body = await request.json();
  } catch {
    return jsonError("Invalid request body", 400);
  }

  const guildId = String(body.guildId || "").trim();
  const plan = String(body.plan || "").trim().toLowerCase();
  if (!/^\d{10,25}$/.test(guildId)) return jsonError("Invalid server", 400);
  if (plan !== "pro" && plan !== "business") {
    return jsonError("Choose Pro or Business", 400);
  }
  if (!priceIdForPlan(plan)) {
    return jsonError(`No Stripe price is configured for the ${plan} plan.`, 503);
  }

  const owner = isBotOwner(token.sub);
  if (!owner) {
    const accessToken = (token as { accessToken?: string }).accessToken;
    if (!accessToken) return jsonError("Discord session expired. Sign in again", 401);
    const guilds = await fetchUserGuilds(accessToken);
    if (!guilds) return jsonError("Discord session expired. Sign in again", 401);
    const guild = guilds.find((item) => item.id === guildId);
    if (!guild || !canManageGuild(guild)) {
      return jsonError("You need Manage Server permission for this guild", 403);
    }
  }

  let customerId: string | null = null;
  try {
    const billing = await api.getGuildBilling(guildId);
    customerId = billing.stripe_customer_id || null;
  } catch {
    customerId = null;
  }

  const baseUrl = (process.env.NEXTAUTH_URL || request.nextUrl.origin).replace(/\/+$/, "");

  try {
    const session = await createCheckoutSession({
      guildId,
      plan,
      baseUrl,
      customerId,
      customerEmail: token.email || null,
    });
    if (!session.url) return jsonError("Stripe did not return a checkout URL", 502);
    return NextResponse.json({ url: session.url });
  } catch (error: any) {
    console.error("Stripe checkout failed:", error);
    return jsonError(error?.message || "Could not start checkout", 502);
  }
}
