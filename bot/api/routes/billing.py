"""Commercial plan, usage, and Stripe event endpoints.

The dashboard proxy is the authorization layer for real users. These routes sit
behind the shared ``DASHBOARD_API_KEY`` and are only called by the dashboard or
by the Stripe webhook handler. The bot owner still needs the dashboard's owner
check before it can change a guild's plan.
"""

from __future__ import annotations

from datetime import datetime, timezone
from typing import TYPE_CHECKING

from fastapi import APIRouter, Depends, HTTPException

from api.dependencies import get_bot
from api.schemas import (
    AdminServerSummary,
    AdminServersResponse,
    BillingUpdate,
    GuildBilling,
    PlanInfo,
    StripeBillingEvent,
)
from utils.plans import (
    default_plan_doc,
    normalize_plan_id,
    plan_catalog,
    public_billing,
    today_key,
    usage_id,
)

if TYPE_CHECKING:
    from core.midvox import midvox

router = APIRouter()


def _mongo(bot: "midvox"):
    mongo = getattr(bot, "mongo", None)
    if mongo is None:
        raise HTTPException(status_code=503, detail="MongoDB is unavailable.")
    return mongo


async def _usage_today(mongo, guild_id) -> int:
    try:
        doc = await mongo.plan_usage.find_one({"_id": usage_id(guild_id)})
    except Exception:
        return 0
    return int((doc or {}).get("downloads") or 0)


@router.get("/plans", response_model=list[PlanInfo], summary="List commercial plans")
async def list_plans():
    return [PlanInfo(**entry) for entry in plan_catalog()]


@router.get(
    "/guild/{guild_id}",
    response_model=GuildBilling,
    summary="Get a guild's plan and today's usage",
)
async def get_guild_billing(guild_id: int, bot: "midvox" = Depends(get_bot)):
    mongo = _mongo(bot)
    doc = await mongo.guild_plans.find_one({"_id": str(guild_id)})
    downloads = await _usage_today(mongo, guild_id)
    return GuildBilling(**public_billing(guild_id, doc, downloads))


@router.post(
    "/guild/{guild_id}",
    response_model=GuildBilling,
    summary="Grant or change a guild's plan (bot owner)",
)
async def set_guild_billing(
    guild_id: int,
    data: BillingUpdate,
    bot: "midvox" = Depends(get_bot),
):
    mongo = _mongo(bot)
    plan_id = normalize_plan_id(data.plan)
    now = datetime.now(timezone.utc).isoformat()
    doc = {
        "guild_id": int(guild_id),
        "plan": plan_id,
        "status": (data.status or "active").strip().lower(),
        "source": (data.source or "manual").strip().lower(),
        "current_period_end": data.current_period_end,
        "updated_at": now,
        "updated_by": data.updated_by,
    }
    if data.note:
        doc["note"] = data.note

    existing = await mongo.guild_plans.find_one({"_id": str(guild_id)}) or default_plan_doc(guild_id)
    update = {
        "$set": {
            **doc,
            "stripe_customer_id": existing.get("stripe_customer_id"),
            "stripe_subscription_id": (
                existing.get("stripe_subscription_id")
                if plan_id != "free"
                else None
            ),
        }
    }
    if plan_id == "free":
        update["$set"]["status"] = "active"
        update["$set"]["source"] = "manual" if data.source != "stripe" else data.source

    await mongo.guild_plans.update_one({"_id": str(guild_id)}, update, upsert=True)
    downloads = await _usage_today(mongo, guild_id)
    fresh = await mongo.guild_plans.find_one({"_id": str(guild_id)})
    return GuildBilling(**public_billing(guild_id, fresh, downloads))


@router.post("/stripe/event", summary="Apply a verified Stripe subscription event")
async def apply_stripe_event(payload: StripeBillingEvent, bot: "midvox" = Depends(get_bot)):
    """Idempotently store and apply an event forwarded by the dashboard.

    The dashboard verifies the Stripe signature before calling this route, so
    the bot never needs to hold the webhook secret.
    """
    mongo = _mongo(bot)
    event = {
        "_id": payload.event_id,
        "type": payload.event_type,
        "guild_id": str(payload.guild_id),
        "plan": normalize_plan_id(payload.plan),
        "status": (payload.status or "active").strip().lower(),
        "customer_id": payload.customer_id,
        "subscription_id": payload.subscription_id,
        "current_period_end": payload.current_period_end,
        "received_at": datetime.now(timezone.utc).isoformat(),
    }
    result = await mongo.billing_events.update_one(
        {"_id": payload.event_id},
        {"$setOnInsert": event},
        upsert=True,
    )
    if result.upserted_id is None:
        return {"status": "duplicate", "event_id": payload.event_id}

    plan_id = normalize_plan_id(payload.plan)
    existing = await mongo.guild_plans.find_one({"_id": str(payload.guild_id)}) or {}
    update = {
        "guild_id": int(payload.guild_id),
        "plan": plan_id,
        "status": event["status"],
        "source": "stripe",
        "stripe_customer_id": payload.customer_id or existing.get("stripe_customer_id"),
        "stripe_subscription_id": payload.subscription_id,
        "current_period_end": payload.current_period_end,
        "updated_at": event["received_at"],
        "updated_by": "stripe",
    }
    if plan_id == "free" or event["status"] in ("canceled", "unpaid", "incomplete_expired"):
        update["plan"] = "free"
        update["status"] = event["status"] if event["status"] != "active" else "canceled"

    await mongo.guild_plans.update_one(
        {"_id": str(payload.guild_id)}, {"$set": update}, upsert=True
    )
    return {"status": "applied", "event_id": payload.event_id, "plan": update["plan"]}


@router.get(
    "/servers",
    response_model=AdminServersResponse,
    summary="Owner overview of every server with member counts and plan",
)
async def list_servers_overview(bot: "midvox" = Depends(get_bot)):
    mongo = _mongo(bot)
    plans = {doc["_id"]: doc async for doc in mongo.guild_plans.find({})}
    usage = {
        doc["guild_id"]: int(doc.get("downloads") or 0)
        async for doc in mongo.plan_usage.find({"date": today_key()})
    }

    servers: list[AdminServerSummary] = []
    total_members = 0
    premium_servers = 0
    for guild in bot.guilds:
        guild_key = str(guild.id)
        plan_doc = plans.get(guild_key)
        plan_id = normalize_plan_id((plan_doc or {}).get("plan"))
        if plan_id != "free":
            premium_servers += 1
        members = int(guild.member_count or 0)
        total_members += members
        joined_at = getattr(getattr(guild, "me", None), "joined_at", None)
        servers.append(
            AdminServerSummary(
                id=guild_key,
                name=guild.name,
                icon_url=str(guild.icon.url) if guild.icon else None,
                owner_id=str(guild.owner_id),
                member_count=members,
                plan=plan_id,
                downloads_today=usage.get(guild.id, 0),
                joined_at=joined_at.isoformat() if joined_at else None,
                is_premium=plan_id != "free",
            )
        )

    servers.sort(key=lambda item: item.member_count, reverse=True)
    return AdminServersResponse(
        servers=servers,
        total_servers=len(servers),
        total_members=total_members,
        premium_servers=premium_servers,
    )
