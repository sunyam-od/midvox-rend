"""Commercial plan catalog and quota helpers.

The bot, the FastAPI service, and the dashboard all describe the same three
plans. Keep the catalog here authoritative for Python code and mirror it in
``dashboard/lib/plans.ts`` for the public pages.

Only the free plan has a hard download cap by default. Paid plans are stored in
MongoDB and can be granted manually by the bot owner or activated by Stripe
through the dashboard webhook. Nothing in this module performs network I/O, so
it is safe to import from tests and from the download hot path.
"""

from __future__ import annotations

import os
from datetime import datetime, timezone
from typing import Any, Dict, Iterable, Optional

PLAN_ORDER = ("free", "pro", "business")


class PlanLimitError(ValueError):
    """Raised when a plan limit blocks a configuration change."""

_PLAN_ALIASES = {
    "": "free",
    "none": "free",
    "basic": "free",
    "starter": "free",
    "free": "free",
    "premium": "pro",
    "plus": "pro",
    "pro": "pro",
    "team": "pro",
    "business": "business",
    "enterprise": "business",
    "ultimate": "business",
}


def _env_int(name: str, default: int) -> int:
    raw = (os.getenv(name) or "").strip()
    if not raw:
        return default
    try:
        return max(0, int(raw))
    except ValueError:
        return default


def plan_catalog() -> list[dict]:
    """Return the public plan list, newest limits included."""
    return [
        {
            "id": "free",
            "name": "Free",
            "price_monthly": 0,
            "tagline": "Everything you need to try MidVox.",
            "downloads_per_day": _env_int("FREE_DOWNLOADS_PER_DAY", 30),
            "channels": _env_int("FREE_DOWNLOAD_CHANNELS", 2),
            "best_quality": False,
            "support": "Community support",
            "features": [
                "YouTube Shorts and Instagram Reels",
                "Security, welcome, and role tools",
                "Community support",
            ],
        },
        {
            "id": "pro",
            "name": "Pro",
            "price_monthly": 9,
            "tagline": "For active communities that share every day.",
            "downloads_per_day": _env_int("PRO_DOWNLOADS_PER_DAY", 750),
            "channels": _env_int("PRO_DOWNLOAD_CHANNELS", 10),
            "best_quality": True,
            "support": "Priority support",
            "features": [
                "750 downloads per day",
                "Up to 10 watch channels",
                "Best available quality",
                "Priority support",
            ],
        },
        {
            "id": "business",
            "name": "Business",
            "price_monthly": 29,
            "tagline": "For networks, studios, and large servers.",
            "downloads_per_day": _env_int("BUSINESS_DOWNLOADS_PER_DAY", 0),
            "channels": _env_int("BUSINESS_DOWNLOAD_CHANNELS", 0),
            "best_quality": True,
            "support": "Dedicated support",
            "features": [
                "Unlimited downloads",
                "Unlimited watch channels",
                "Best available quality",
                "Dedicated support",
                "Custom limits on request",
            ],
        },
    ]


def normalize_plan_id(value: Any) -> str:
    return _PLAN_ALIASES.get(str(value or "").strip().lower(), "free")


def is_known_plan(value: Any) -> bool:
    """True when a value is an accepted plan id or alias."""
    return str(value or "").strip().lower() in _PLAN_ALIASES


def plan_limits(plan_id: Any) -> dict:
    plan = normalize_plan_id(plan_id)
    for entry in plan_catalog():
        if entry["id"] == plan:
            return {
                "downloads_per_day": int(entry["downloads_per_day"]),
                "channels": int(entry["channels"]),
                "best_quality": bool(entry["best_quality"]),
            }
    return {"downloads_per_day": 0, "channels": 0, "best_quality": False}


def plan_price(plan_id: Any) -> int:
    plan = normalize_plan_id(plan_id)
    for entry in plan_catalog():
        if entry["id"] == plan:
            return int(entry["price_monthly"])
    return 0


def today_key(now: Optional[datetime] = None) -> str:
    moment = now or datetime.now(timezone.utc)
    return moment.astimezone(timezone.utc).strftime("%Y-%m-%d")


def usage_id(guild_id: Any, now: Optional[datetime] = None) -> str:
    return f"{guild_id}:{today_key(now)}"


def quota_remaining(plan_id: Any, downloads_today: int) -> Optional[int]:
    """Return remaining downloads, or ``None`` when the plan is unlimited."""
    limit = plan_limits(plan_id)["downloads_per_day"]
    if limit <= 0:
        return None
    return max(0, limit - max(0, int(downloads_today or 0)))


def quota_allows(plan_id: Any, downloads_today: int) -> bool:
    remaining = quota_remaining(plan_id, downloads_today)
    return remaining is None or remaining > 0


def default_plan_doc(guild_id: Any) -> dict:
    return {
        "_id": str(guild_id),
        "guild_id": int(guild_id),
        "plan": "free",
        "status": "active",
        "source": "free",
        "stripe_customer_id": None,
        "stripe_subscription_id": None,
        "current_period_end": None,
        "updated_at": datetime.now(timezone.utc).isoformat(),
        "updated_by": None,
    }


def public_billing(
    guild_id: Any,
    plan_doc: Optional[dict],
    downloads_today: int = 0,
) -> dict:
    """Shape a plan document into the JSON returned by the bot API."""
    doc = plan_doc or {}
    plan_id = normalize_plan_id(doc.get("plan"))
    limits = plan_limits(plan_id)
    limit = limits["downloads_per_day"]
    downloads = max(0, int(downloads_today or 0))
    return {
        "guild_id": str(guild_id),
        "plan": plan_id,
        "plan_name": next(
            (entry["name"] for entry in plan_catalog() if entry["id"] == plan_id),
            "Free",
        ),
        "price_monthly": plan_price(plan_id),
        "status": str(doc.get("status") or "active"),
        "source": str(doc.get("source") or ("free" if plan_id == "free" else "manual")),
        "downloads_today": downloads,
        "downloads_limit": limit,
        "downloads_remaining": None if limit <= 0 else max(0, limit - downloads),
        "channels_limit": limits["channels"],
        "best_quality": limits["best_quality"],
        "stripe_customer_id": doc.get("stripe_customer_id"),
        "stripe_subscription_id": doc.get("stripe_subscription_id"),
        "current_period_end": doc.get("current_period_end"),
        "updated_at": doc.get("updated_at"),
    }


def usage_doc_default(guild_id: Any, now: Optional[datetime] = None) -> dict:
    key = usage_id(guild_id, now)
    return {
        "_id": key,
        "guild_id": int(guild_id),
        "date": today_key(now),
        "downloads": 0,
        "sources": {},
    }
