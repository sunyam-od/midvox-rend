import importlib.util
import unittest
from datetime import datetime, timezone
from pathlib import Path

SOURCE = Path(__file__).resolve().parents[1] / "utils/plans.py"
SPEC = importlib.util.spec_from_file_location("plans_under_test", SOURCE)
PLANS = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(PLANS)

default_plan_doc = PLANS.default_plan_doc
normalize_plan_id = PLANS.normalize_plan_id
plan_catalog = PLANS.plan_catalog
plan_limits = PLANS.plan_limits
public_billing = PLANS.public_billing
quota_allows = PLANS.quota_allows
quota_remaining = PLANS.quota_remaining
today_key = PLANS.today_key
usage_id = PLANS.usage_id


class PlanCatalogTests(unittest.TestCase):
    def test_catalog_has_stable_ids(self):
        self.assertEqual([p["id"] for p in plan_catalog()], ["free", "pro", "business"])

    def test_aliases_normalize(self):
        self.assertEqual(normalize_plan_id("Premium"), "pro")
        self.assertEqual(normalize_plan_id("enterprise"), "business")
        self.assertEqual(normalize_plan_id(""), "free")
        self.assertEqual(normalize_plan_id("unknown"), "free")
        self.assertEqual(normalize_plan_id(None), "free")

    def test_limits(self):
        self.assertGreater(plan_limits("free")["downloads_per_day"], 0)
        self.assertGreaterEqual(plan_limits("pro")["downloads_per_day"], plan_limits("free")["downloads_per_day"])
        self.assertEqual(plan_limits("business")["downloads_per_day"], 0)
        self.assertFalse(plan_limits("free")["best_quality"])
        self.assertTrue(plan_limits("pro")["best_quality"])


class QuotaTests(unittest.TestCase):
    def test_free_quota(self):
        limit = plan_limits("free")["downloads_per_day"]
        self.assertTrue(quota_allows("free", limit - 1))
        self.assertFalse(quota_allows("free", limit))
        self.assertEqual(quota_remaining("free", limit - 2), 2)

    def test_business_is_unlimited(self):
        self.assertTrue(quota_allows("business", 10**9))
        self.assertIsNone(quota_remaining("business", 10**9))

    def test_usage_id_is_utc_day(self):
        moment = datetime(2026, 12, 12, 23, 59, tzinfo=timezone.utc)
        self.assertEqual(today_key(moment), "2026-12-12")
        self.assertEqual(usage_id(123, moment), "123:2026-12-12")


class BillingShapeTests(unittest.TestCase):
    def test_default_doc_is_free(self):
        doc = default_plan_doc(42)
        self.assertEqual(doc["_id"], "42")
        self.assertEqual(doc["plan"], "free")

    def test_public_billing_free(self):
        payload = public_billing(42, default_plan_doc(42), downloads_today=5)
        self.assertEqual(payload["plan"], "free")
        self.assertEqual(payload["guild_id"], "42")
        self.assertEqual(payload["downloads_today"], 5)
        self.assertIsNotNone(payload["downloads_remaining"])

    def test_public_billing_pro(self):
        doc = default_plan_doc(42)
        doc.update({"plan": "premium", "source": "stripe", "status": "active"})
        payload = public_billing(42, doc, downloads_today=10)
        self.assertEqual(payload["plan"], "pro")
        self.assertEqual(payload["plan_name"], "Pro")
        self.assertEqual(payload["source"], "stripe")
        self.assertIsNotNone(payload["downloads_remaining"])


if __name__ == "__main__":
    unittest.main()
