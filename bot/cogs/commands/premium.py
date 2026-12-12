"""User-facing plan information and owner plan controls.

The dashboard is the primary billing surface. These commands exist so server
managers can check their quota in Discord and so the bot owner can grant or
revoke a plan without opening the dashboard.
"""

from __future__ import annotations

from datetime import datetime, timezone

import discord
from discord.ext import commands

from utils.plans import (
    default_plan_doc,
    is_known_plan,
    normalize_plan_id,
    plan_catalog,
    plan_limits,
    public_billing,
    today_key,
    usage_id,
)


class Premium(commands.Cog, name="Premium"):
    def __init__(self, bot):
        self.bot = bot

    def help_custom(self):
        return (
            "💎",
            "Plan Commands",
            "Check your download plan and daily usage",
        )

    @property
    def mongo(self):
        return getattr(self.bot, "mongo", None)

    async def _billing(self, guild_id):
        if not self.mongo:
            return public_billing(guild_id, default_plan_doc(guild_id), 0)
        try:
            doc = await self.mongo.guild_plans.find_one({"_id": str(guild_id)})
            usage = await self.mongo.plan_usage.find_one({"_id": usage_id(guild_id)})
        except Exception:
            return public_billing(guild_id, default_plan_doc(guild_id), 0)
        downloads = int((usage or {}).get("downloads") or 0)
        return public_billing(guild_id, doc or default_plan_doc(guild_id), downloads)

    @commands.hybrid_command(
        name="plan",
        aliases=["premium", "billing", "myplan"],
        help="Shows this server's download plan and today's usage.",
    )
    @commands.guild_only()
    @commands.cooldown(1, 5, commands.BucketType.user)
    async def plan(self, ctx: commands.Context):
        billing = await self._billing(ctx.guild.id)
        limit = billing["downloads_limit"]
        usage = (
            f"**{billing['downloads_today']} / {limit}**"
            if limit > 0
            else f"**{billing['downloads_today']} / unlimited**"
        )
        embed = discord.Embed(
            title=f"{ctx.guild.name} — {billing['plan_name']} plan",
            color=discord.Color.blurple(),
        )
        embed.add_field(name="Downloads today", value=usage, inline=True)
        embed.add_field(
            name="Remaining",
            value=(
                "Unlimited"
                if billing["downloads_remaining"] is None
                else str(billing["downloads_remaining"])
            ),
            inline=True,
        )
        embed.add_field(
            name="Watch channels",
            value=(
                f"{billing['channels_limit']} allowed"
                if billing["channels_limit"] > 0
                else "Unlimited"
            ),
            inline=True,
        )
        if billing["plan"] == "free":
            embed.add_field(
                name="Upgrade",
                value=(
                    "Open the dashboard billing page to raise the daily limit "
                    "and unlock more watch channels."
                ),
                inline=False,
            )
        embed.set_footer(text="Limits reset at 00:00 UTC")
        await ctx.reply(embed=embed, mention_author=False)

    @commands.command(name="setplan", help="Owner only: set a server's plan.")
    @commands.is_owner()
    async def setplan(self, ctx: commands.Context, guild_id: int, plan: str):
        if not is_known_plan(plan):
            await ctx.reply(
                "Unknown plan. Use `free`, `pro`, or `business`.", mention_author=False
            )
            return
        plan_id = normalize_plan_id(plan)
        if not self.mongo:
            await ctx.reply("MongoDB is unavailable right now.", mention_author=False)
            return

        existing = (
            await self.mongo.guild_plans.find_one({"_id": str(guild_id)})
            or default_plan_doc(guild_id)
        )
        await self.mongo.guild_plans.update_one(
            {"_id": str(guild_id)},
            {
                "$set": {
                    "guild_id": int(guild_id),
                    "plan": plan_id,
                    "status": "active",
                    "source": "manual",
                    "stripe_customer_id": existing.get("stripe_customer_id"),
                    "stripe_subscription_id": (
                        None if plan_id == "free" else existing.get("stripe_subscription_id")
                    ),
                    "updated_at": datetime.now(timezone.utc).isoformat(),
                    "updated_by": str(ctx.author.id),
                }
            },
            upsert=True,
        )
        limits = plan_limits(plan_id)
        await ctx.reply(
            f"Set guild `{guild_id}` to **{plan_id}** "
            f"({limits['downloads_per_day'] or 'unlimited'} downloads/day).",
            mention_author=False,
        )

    @commands.command(name="planstats", help="Owner only: plan distribution.")
    @commands.is_owner()
    async def planstats(self, ctx: commands.Context):
        if not self.mongo:
            await ctx.reply("MongoDB is unavailable right now.", mention_author=False)
            return
        counts = {plan["id"]: 0 for plan in plan_catalog()}
        premium = 0
        async for doc in self.mongo.guild_plans.find({}):
            plan_id = normalize_plan_id(doc.get("plan"))
            counts[plan_id] = counts.get(plan_id, 0) + 1
            if plan_id != "free":
                premium += 1
        total = len(self.bot.guilds)
        embed = discord.Embed(
            title="Plan distribution",
            description=(
                f"**{total}** servers · **{premium}** on paid plans\n"
                f"Free: **{counts.get('free', 0)}**\n"
                f"Pro: **{counts.get('pro', 0)}**\n"
                f"Business: **{counts.get('business', 0)}**"
            ),
            color=discord.Color.blurple(),
        )
        await ctx.reply(embed=embed, mention_author=False)


async def setup(bot):
    await bot.add_cog(Premium(bot))
