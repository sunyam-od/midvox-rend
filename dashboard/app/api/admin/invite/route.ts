import { NextRequest, NextResponse } from "next/server";
import { getToken } from "next-auth/jwt";
import { isBotOwner } from "@/lib/admin";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const API_URL = (
  process.env.API_INTERNAL_URL || "http://127.0.0.1:5001/api/v1"
).replace(/\/+$/, "");
const API_KEY = process.env.DASHBOARD_API_KEY?.trim();
const MAX_BODY_BYTES = 16 * 1024;

function jsonError(detail: string, status: number) {
  return NextResponse.json(
    { detail },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

function hasValidOrigin(req: NextRequest): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return false;
  if (req.headers.get("sec-fetch-site") === "cross-site") return false;

  const allowedOrigins = new Set<string>();
  try {
    allowedOrigins.add(new URL(req.url).origin);
  } catch {
    // Ignore malformed request URLs.
  }

  const configuredOrigin = process.env.NEXTAUTH_URL?.trim();
  if (configuredOrigin) {
    try {
      allowedOrigins.add(new URL(configuredOrigin).origin);
    } catch {
      // Ignore malformed configuration values.
    }
  }

  const forwardedHost = req.headers.get("x-forwarded-host");
  if (forwardedHost) {
    const proto = req.headers.get("x-forwarded-proto") || "https";
    allowedOrigins.add(`${proto}://${forwardedHost}`);
  }

  return allowedOrigins.has(origin);
}

/**
 * Create a single-use join invite for the signed-in bot owner.
 *
 * The target user is always the session owner. If they are already a member,
 * the bot returns `already_member` instead of creating an invite.
 */
export async function POST(req: NextRequest) {
  if (!API_KEY) {
    return jsonError("Dashboard API key is not configured", 500);
  }

  if (!hasValidOrigin(req)) {
    return jsonError("Cross-site request blocked", 403);
  }

  let token: Awaited<ReturnType<typeof getToken>>;
  try {
    token = await getToken({
      req,
      secret: process.env.NEXTAUTH_SECRET,
      secureCookie: process.env.NODE_ENV === "production",
    });
  } catch {
    return jsonError("Could not verify your session", 401);
  }

  if (!token?.sub) {
    return jsonError("Sign in with Discord to continue", 401);
  }

  if (!isBotOwner(token.sub)) {
    return jsonError("Bot owner access required", 403);
  }

  const contentLength = Number(req.headers.get("content-length") || "0");
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
    return jsonError("Request body is too large", 413);
  }

  let payload: { guild_id?: unknown };
  try {
    const text = await req.text();
    if (new TextEncoder().encode(text).length > MAX_BODY_BYTES) {
      return jsonError("Request body is too large", 413);
    }
    payload = text ? JSON.parse(text) : {};
  } catch {
    return jsonError("Request body must be valid JSON", 400);
  }

  const guildId = String(payload?.guild_id ?? "").trim();
  if (!/^\d{17,20}$/.test(guildId)) {
    return jsonError("A valid guild ID is required", 400);
  }

  const userId = String(token.sub);
  if (!/^\d{17,20}$/.test(userId)) {
    return jsonError("The session user ID is invalid", 401);
  }

  try {
    const response = await fetch(
      `${API_URL}/guilds/${guildId}/owner-invite`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${API_KEY}`,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({ user_id: Number(userId) }),
        cache: "no-store",
        signal: AbortSignal.timeout(30_000),
      },
    );

    const data = await response.arrayBuffer();
    return new NextResponse(data, {
      status: response.status,
      headers: { "Cache-Control": "no-store", "Content-Type": "application/json" },
    });
  } catch (error: any) {
    const timedOut =
      error?.name === "TimeoutError" || error?.name === "AbortError";
    return jsonError(
      timedOut ? "The bot API timed out" : "Failed to reach the bot API",
      502,
    );
  }
}
