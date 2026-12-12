import os
from dotenv import load_dotenv

load_dotenv()

TOKEN      = os.environ.get("TOKEN")
BRAND_NAME = os.environ.get("brand_name", "MidVox")
NAME       = BRAND_NAME
BotName    = BRAND_NAME

PROJECT_URL = os.getenv("PROJECT_URL", "https://github.com/suneo779/midvox")
SUPPORT_URL = os.getenv("SUPPORT_URL", PROJECT_URL)

# Compatibility aliases used by older command modules.
server = SUPPORT_URL
serverLink = SUPPORT_URL

CMD_WEBHOOK_URL = os.getenv("CMD_WEBHOOK_URL")

# ── Owner / Staff IDs ─────────────────────────────────────────────────────────
# OWNER_IDS is required in production. There is deliberately no built-in owner
# ID: a missing value must not grant anybody operator access.

def _parse_ids(env_key: str) -> list[int]:
    raw = os.getenv(env_key, "").strip()
    ids = [int(p.strip()) for p in raw.split(",") if p.strip().isdigit()]
    return ids

OWNER_IDS:     list[int] = _parse_ids("OWNER_IDS")
OWNER_IDS_STR: list[str] = [str(i) for i in OWNER_IDS]

# Aliases kept for backwards compatibility with files that import these names
BOT_OWNER_IDS     = OWNER_IDS
BOT_OWNER_IDS_STR = OWNER_IDS_STR
STAFF_IDS         = OWNER_IDS
STAFF_IDS_STR     = OWNER_IDS_STR
