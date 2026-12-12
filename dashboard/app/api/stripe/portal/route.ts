import { NextRequest, NextResponse } from "next/server";
import { getToken } from "next-auth/jwt";
import { api } from "@/lib/api";
import { isBotOwner } from "@/lib/admin";
import { canManageGuild, fetchUserGuilds } from "@/lib/discord-access";
import { createPortalSession, stripeSecret } from "@/lib/stripe";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function jsonError(detail: string, status: number) {
  return NextResponse.json({ detail }, { status });
}

export async function POST(request: NextRequest) {
  if (!stripeSecret()) {
    return jsonError("Billing is not enabled on this deployment.", 503);
  }

  const token = await getToken({
    req: request,
    secret: process.env.NEXTAUTH_SECRET,
    secureCookie: process.env.NODE_ENV === "production",
  });
  if (!token?.sub) return jsonError("Sign in to continue", 401);

  let body: { guildId?: string };
  try {
    body = await request.json();
  } catch {
    return jsonError("Invalid request body", 400);
  }

  const guildId = String(body.guildId || "").trim();
  if (!/^\d{10,25}$/.test(guildId)) return jsonError("Invalid server", 400);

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
  } catch (error: any) {
    return jsonError(error?.message || "Could not read this server's billing", 502);
  }

  if (!customerId) {
    return jsonError(
      "This server does not have a Stripe customer yet. Start a subscription first.",
      400,
    );
  }

  const baseUrl = (process.env.NEXTAUTH_URL || request.nextUrl.origin).replace(/\/+$/, "");

  try {
    const session = await createPortalSession({ customerId, baseUrl, guildId });
    if (!session.url) return jsonError("Stripe did not return a portal URL", 502);
    return NextResponse.json({ url: session.url });
  } catch (error: any) {
    console.error("Stripe portal failed:", error);
    return jsonError(error?.message || "Could not open the billing portal", 502);
  }
}
