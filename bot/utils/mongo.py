"""Durable state storage for guild configuration and user-scoped records.

The bot's legacy cogs still use SQLite/JSON files at runtime. This module keeps
those files as an ephemeral cache while storing the durable state in separate
MongoDB databases:

``midvox_guilds``
    Guild configuration tables.
``midvox_users``
    User-scoped tables such as XP, invite counters, warnings, and birthdays.
``midvox``
    System metadata, migrations, emoji overrides, and encrypted owner logins.

Separating the durable stores keeps customer-server configuration apart from
personal user records while preserving the existing cog database paths.
"""
import os, re, glob
import asyncio
import hashlib
import json
import sqlite3
import tempfile
import uuid
from datetime import datetime, timezone
from motor.motor_asyncio import AsyncIOMotorClient


BOT_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
STATE_PATTERNS = (
    "db/*.db",
    "*.db",
    "db/*.json",
    "jsondb/*.json",
)

SCOPE_GUILD = "guild"
SCOPE_USER = "user"
SCOPE_SYSTEM = "system"
SCOPES = (SCOPE_GUILD, SCOPE_USER, SCOPE_SYSTEM)

# Files that contain only system/operator state.
SYSTEM_STATE_FILES = {
    "db/admin_config.db",
    "db/stats.db",
}

# Files that contain only user-scoped state.
USER_STATE_FILES = {
    "db/afk.db",
    "db/badges.db",
    "db/np.db",
    "jsondb/birthdays.json",
}

# Mixed files where individual tables hold user records.
USER_TABLES = {
    "db/ai_data.db": {
        "chatbot_history",
        "conversation_memory",
        "trivia_scores",
        "user_personalities",
    },
    "db/block.db": {"user_blacklist"},
    "db/j2c_data.db": {"blocked_users"},
    "db/jail.db": {"jailed"},
    "db/leveling.db": {"user_xp", "users"},
    "db/messages.db": {"messages"},
    "db/ticket.db": {"user_ticket_counts"},
    "db/verification.db": {"verification_logs"},
    "db/warn.db": {"warns"},
}

# Dynamic per-guild invite tables: invites_<guild_id>.
INVITE_TABLE_PREFIX = "invites_"


def _discover_state_paths():
    """Find every mutable settings file used by the legacy cogs."""
    paths = set()
    for pattern in STATE_PATTERNS:
        paths.update(glob.glob(os.path.join(BOT_ROOT, pattern)))
    return sorted(path for path in paths if os.path.isfile(path))


def _state_key(path):
    return os.path.relpath(os.path.abspath(path), BOT_ROOT).replace(os.sep, "/")


def _safe_state_path(key):
    candidate = os.path.abspath(os.path.join(BOT_ROOT, key.replace("/", os.sep)))
    try:
        inside_root = os.path.commonpath((BOT_ROOT, candidate)) == BOT_ROOT
    except ValueError:
        inside_root = False
    return candidate if inside_root else None


def _normalise_key(key):
    return str(key or "").replace("\\", "/").lstrip("./")


def state_file_scope(key):
    """Return the default scope for a state file."""
    key = _normalise_key(key)
    if key in SYSTEM_STATE_FILES:
        return SCOPE_SYSTEM
    if key in USER_STATE_FILES:
        return SCOPE_USER
    return SCOPE_GUILD


def state_table_scope(key, table):
    """Return the durable database that owns one SQLite table."""
    key = _normalise_key(key)
    file_scope = state_file_scope(key)
    if file_scope in (SCOPE_SYSTEM, SCOPE_USER):
        return file_scope
    if table in USER_TABLES.get(key, set()):
        return SCOPE_USER
    if key == "db/invite.db" and table.startswith(INVITE_TABLE_PREFIX):
        return SCOPE_USER
    return SCOPE_GUILD


def _read_consistent_state(path):
    """Read a settings file, snapshotting SQLite through its backup API.

    Reading a live SQLite file as raw bytes can miss WAL data or upload a
    torn database. SQLite's backup API produces a consistent online snapshot.
    """
    if not path.lower().endswith(".db"):
        with open(path, "rb") as state_file:
            data = state_file.read()
        # Never replace the online copy with a half-written JSON document.
        json.loads(data.decode("utf-8-sig"))
        return data

    fd, snapshot_path = tempfile.mkstemp(prefix="midvox-state-", suffix=".db")
    os.close(fd)
    source = target = None
    try:
        source = sqlite3.connect(f"file:{path}?mode=ro", uri=True, timeout=10)
        target = sqlite3.connect(snapshot_path)
        source.backup(target)
        target.close()
        target = None
        source.close()
        source = None
        with open(snapshot_path, "rb") as state_file:
            return state_file.read()
    finally:
        if target is not None:
            target.close()
        if source is not None:
            source.close()
        try:
            os.remove(snapshot_path)
        except OSError:
            pass


def normalize_mongo_uri(uri):
    """Return a usable Mongo URI, treating Railway's empty quoted value as unset."""
    value = (uri or "").strip().strip('"').strip("'").strip()
    if not value or not value.startswith(("mongodb://", "mongodb+srv://")):
        return None
    return value


def has_valid_mongo_uri(uri=None):
    return normalize_mongo_uri(uri if uri is not None else os.getenv("MONGO_URI")) is not None


def _tls_mongo_uri(uri):
    """Enable TLS without disabling certificate verification."""
    if "tls=" not in uri and "ssl=" not in uri:
        separator = "&" if "?" in uri else "?"
        return f"{uri}{separator}tls=true"
    return uri


def _bson_safe(value):
    if isinstance(value, memoryview):
        return bytes(value)
    if isinstance(value, bytearray):
        return bytes(value)
    return value


def _table_hash(table):
    digest = hashlib.sha256()
    digest.update(str(table.get("sql", "")).encode("utf-8"))
    for field in ("columns", "rows", "indexes", "triggers"):
        digest.update(repr(table.get(field)).encode("utf-8"))
    return digest.hexdigest()


def _secure_file(path):
    try:
        os.chmod(path, 0o600)
    except OSError:
        pass


def _read_sqlite_snapshot(snapshot_path):
    """Serialise every table in a SQLite snapshot without user-specific logic."""
    connection = sqlite3.connect(snapshot_path, timeout=10)
    connection.row_factory = sqlite3.Row
    try:
        master_rows = connection.execute(
            "SELECT type, name, tbl_name, sql FROM sqlite_master "
            "WHERE sql IS NOT NULL ORDER BY type, name"
        ).fetchall()

        table_names = [
            row["name"]
            for row in master_rows
            if row["type"] == "table"
            and row["name"] not in {"sqlite_sequence", "sqlite_stat1"}
        ]
        tables = {}
        for table_name in table_names:
            quoted = '"' + table_name.replace('"', '""') + '"'
            create_row = next(
                (
                    row
                    for row in master_rows
                    if row["type"] == "table" and row["name"] == table_name
                ),
                None,
            )
            if create_row is None:
                continue

            connection.row_factory = None
            cursor = connection.execute(f"SELECT * FROM {quoted}")
            columns = [description[0] for description in cursor.description or []]
            rows = [
                [_bson_safe(value) for value in row]
                for row in cursor.fetchall()
            ]
            connection.row_factory = sqlite3.Row

            indexes = [
                {
                    "name": row["name"],
                    "sql": row["sql"],
                }
                for row in master_rows
                if row["type"] == "index"
                and row["tbl_name"] == table_name
                and row["sql"]
            ]
            triggers = [
                {
                    "name": row["name"],
                    "sql": row["sql"],
                }
                for row in master_rows
                if row["type"] == "trigger"
                and row["tbl_name"] == table_name
                and row["sql"]
            ]
            tables[table_name] = {
                "sql": create_row["sql"],
                "columns": columns,
                "rows": rows,
                "indexes": indexes,
                "triggers": triggers,
            }

        sequences = []
        try:
            sequences = [
                [str(row[0]), int(row[1])]
                for row in connection.execute(
                    "SELECT name, seq FROM sqlite_sequence ORDER BY name"
                ).fetchall()
            ]
        except sqlite3.OperationalError:
            pass

        views = [
            {"name": row["name"], "sql": row["sql"]}
            for row in master_rows
            if row["type"] == "view" and row["sql"]
        ]
        user_version = int(
            connection.execute("PRAGMA user_version").fetchone()[0] or 0
        )
        return {
            "tables": tables,
            "sequences": sequences,
            "views": views,
            "user_version": user_version,
        }
    finally:
        connection.close()


def _read_sqlite_snapshot_bytes(data):
    fd, snapshot_path = tempfile.mkstemp(prefix="midvox-inspect-", suffix=".db")
    os.close(fd)
    try:
        with open(snapshot_path, "wb") as snapshot_file:
            snapshot_file.write(data)
        return _read_sqlite_snapshot(snapshot_path)
    finally:
        try:
            os.remove(snapshot_path)
        except OSError:
            pass


def _build_sqlite_snapshot(target_path, manifest, table_docs):
    """Rebuild a SQLite cache from guild, user, and system table documents."""
    directory = os.path.dirname(target_path)
    if directory:
        os.makedirs(directory, exist_ok=True)

    fd, temp_path = tempfile.mkstemp(
        prefix=".midvox-restore-",
        suffix=".db",
        dir=directory or None,
    )
    os.close(fd)
    connection = None
    try:
        connection = sqlite3.connect(temp_path)
        connection.execute("PRAGMA foreign_keys = OFF")

        ordered_tables = sorted(table_docs)
        for table_name in ordered_tables:
            connection.execute(table_docs[table_name]["sql"])

        for table_name in ordered_tables:
            table = table_docs[table_name]
            rows = table.get("rows") or []
            if not rows:
                continue
            columns = table.get("columns") or []
            if not columns:
                raise ValueError(f"Missing column metadata for table {table_name}")
            quoted = '"' + table_name.replace('"', '""') + '"'
            placeholders = ", ".join("?" for _ in columns)
            connection.executemany(
                f"INSERT INTO {quoted} VALUES ({placeholders})",
                rows,
            )

        for view in manifest.get("views") or []:
            if view.get("sql"):
                connection.execute(view["sql"])

        for table_name in ordered_tables:
            table = table_docs[table_name]
            for index in table.get("indexes") or []:
                if index.get("sql"):
                    connection.execute(index["sql"])
            for trigger in table.get("triggers") or []:
                if trigger.get("sql"):
                    connection.execute(trigger["sql"])

        sequences = manifest.get("sequences") or []
        if sequences:
            has_sequence_table = connection.execute(
                "SELECT 1 FROM sqlite_master WHERE type='table' AND name='sqlite_sequence'"
            ).fetchone()
            if has_sequence_table:
                connection.execute("DELETE FROM sqlite_sequence")
                connection.executemany(
                    "INSERT INTO sqlite_sequence (name, seq) VALUES (?, ?)",
                    sequences,
                )

        user_version = int(manifest.get("user_version") or 0)
        if user_version:
            connection.execute(f"PRAGMA user_version = {user_version}")

        connection.commit()
        connection.close()
        connection = None
        _secure_file(temp_path)
        os.replace(temp_path, target_path)
        _secure_file(target_path)
    finally:
        if connection is not None:
            connection.close()
        try:
            os.remove(temp_path)
        except OSError:
            pass


class MongoManager:
    def __init__(self, uri: str = None, db_name: str = None):
        self._uri = normalize_mongo_uri(uri if uri is not None else os.getenv("MONGO_URI"))
        self._configure_database_names(db_name)
        # motor clients are bound to the event loop they were created on.
        # The bot loop and the FastAPI (uvicorn) loop are different, so we
        # keep one client per loop and hand each caller its own.
        self._clients = {}
        self._state_hashes = {}
        self.last_state_sync_at = None
        self.last_backup_errors = []

    def _configure_database_names(self, db_name=None):
        base = (
            db_name
            or os.getenv("MONGO_DB_NAME")
            or "midvox"
        ).strip().strip('"').strip("'")
        self._db_name = base or "midvox"
        self._guild_db_name = (
            os.getenv("GUILD_DB_NAME") or f"{self._db_name}_guilds"
        ).strip().strip('"').strip("'")
        self._user_db_name = (
            os.getenv("USER_DB_NAME") or f"{self._db_name}_users"
        ).strip().strip('"').strip("'")
        self._system_db_name = (
            os.getenv("SYSTEM_DB_NAME") or self._db_name
        ).strip().strip('"').strip("'")

    def _get_client(self):
        try:
            loop = asyncio.get_running_loop()
        except RuntimeError:
            loop = None
        client = self._clients.get(loop)
        if client is None:
            uri = self._uri
            if not uri:
                raise ValueError("MONGO_URI is not set")
            uri = _tls_mongo_uri(uri)
            client = AsyncIOMotorClient(uri, serverSelectionTimeoutMS=10000)
            self._clients[loop] = client
        return client

    @property
    def _db(self):
        return self._get_client()[self._system_db_name]

    @property
    def _guild_db(self):
        return self._get_client()[self._guild_db_name]

    @property
    def _user_db(self):
        return self._get_client()[self._user_db_name]

    def _scope_db(self, scope):
        if scope == SCOPE_GUILD:
            return self._guild_db
        if scope == SCOPE_USER:
            return self._user_db
        return self._db

    def _scope_databases(self):
        return (
            (SCOPE_GUILD, self._guild_db),
            (SCOPE_USER, self._user_db),
            (SCOPE_SYSTEM, self._db),
        )

    async def connect(self, uri: str = None, db_name: str = None, server_selection_timeout: int = 10000):
        uri = normalize_mongo_uri(uri if uri is not None else os.getenv("MONGO_URI"))
        if not uri:
            raise ValueError("MONGO_URI is not set")
        uri = _tls_mongo_uri(uri)
        client = AsyncIOMotorClient(uri, serverSelectionTimeoutMS=server_selection_timeout)
        try:
            loop = asyncio.get_running_loop()
        except RuntimeError:
            loop = None
        self._clients[loop] = client
        self._configure_database_names(db_name)
        await client.admin.command("ping")
        await self._migrate_legacy_collections()
        return self

    @property
    def database_names(self):
        return {
            "guild": self._guild_db_name,
            "user": self._user_db_name,
            "system": self._system_db_name,
        }

    @property
    def antispamplus_config(self):
        return self._guild_db["antispamplus_config"]

    @property
    def instadl_config(self):
        return self._guild_db["instadl_config"]

    @property
    def media_download_failures(self):
        return self._guild_db["media_download_failures"]

    @property
    def guild_plans(self):
        """Commercial plan state, one document per guild (``_id`` = guild id)."""
        return self._guild_db["guild_plans"]

    @property
    def plan_usage(self):
        """Daily download counters, ``_id`` = ``"<guild_id>:<YYYY-MM-DD>"``."""
        return self._guild_db["plan_usage"]

    @property
    def billing_events(self):
        """Idempotency log for Stripe webhook events (system database)."""
        return self._db["billing_events"]

    async def close(self):
        for client in self._clients.values():
            try:
                client.close()
            except Exception:
                pass

    @property
    def _sqlite_backup(self):
        return self._db["sqlite_backup"]

    @property
    def state_files(self):
        return self._db["state_files"]

    @property
    def emoji_overrides(self):
        return self._db["emoji_overrides"]

    async def _migrate_legacy_collections(self):
        """Move guild collections out of the old shared database once."""
        for collection_name in (
            "antispamplus_config",
            "instadl_config",
            "media_download_failures",
        ):
            source = self._db[collection_name]
            target = self._guild_db[collection_name]
            source_count = await source.count_documents({})
            if source_count == 0:
                continue
            target_count = await target.count_documents({})
            if target_count:
                continue
            async for document in source.find({}):
                await target.replace_one({"_id": document["_id"]}, document, upsert=True)
            await source.delete_many({})
            print(f"[MongoState] migrated {collection_name} to {self._guild_db_name}")

    @property
    def state_tables_collections(self):
        return tuple(
            (scope, database["state_tables"])
            for scope, database in self._scope_databases()
        )

    async def save_emoji_override(self, var_name: str, name: str, emoji_id: str, animated: bool = False):
        await self.emoji_overrides.replace_one(
            {"_id": var_name},
            {"_id": var_name, "name": name, "emoji_id": emoji_id, "animated": animated, "manual": True},
            upsert=True,
        )

    async def save_emoji_overrides_bulk(self, entries: list):
        """Save multiple emoji overrides at once."""
        if not entries:
            return
        from pymongo import ReplaceOne
        ops = [
            ReplaceOne(
                {"_id": e["var_name"]},
                {"_id": e["var_name"], "name": e["name"], "emoji_id": e["emoji_id"], "animated": e.get("animated", False), "manual": True},
                upsert=True,
            ) for e in entries
        ]
        await self.emoji_overrides.bulk_write(ops)

    async def delete_emoji_override(self, var_name: str):
        await self.emoji_overrides.delete_one({"_id": var_name})

    async def get_all_emoji_overrides(self):
        docs = await self.emoji_overrides.find({"manual": True}).to_list(None)
        return docs

    async def apply_emoji_overrides_to_file(self, emoji_py_path: str):
        """Apply MongoDB overrides to emoji.py (overwriting synced/default values)."""
        docs = await self.get_all_emoji_overrides()
        if not docs:
            return False
        with open(emoji_py_path, "r", encoding="utf-8") as f:
            content = f.read()
        changed = False
        for doc in docs:
            var_name = doc["_id"]
            name = doc["name"]
            eid = doc["emoji_id"]
            animated = doc.get("animated", False)
            a = "a" if animated else ""
            new_line = f'{var_name} = "<{a}:{name}:{eid}>"'
            match = re.search(rf'^{re.escape(var_name)}\s*=\s*".*?"', content, re.MULTILINE)
            if match:
                content = content[:match.start()] + new_line + content[match.end():]
                changed = True
        if changed:
            with open(emoji_py_path, "w", encoding="utf-8") as f:
                f.write(content)
        return changed

    async def _store_json_state(self, key, digest, data):
        scope = state_file_scope(key)
        await self._scope_db(scope)["state_json"].replace_one(
            {"_id": key},
            {
                "_id": key,
                "data": data,
                "sha256": digest,
                "updated_at": datetime.now(timezone.utc),
            },
            upsert=True,
        )
        for other_scope, database in self._scope_databases():
            if other_scope != scope:
                await database["state_json"].delete_one({"_id": key})
                await database["state_tables"].delete_many({"file": key})

        await self.state_files.replace_one(
            {"_id": key},
            {
                "_id": key,
                "kind": "json",
                "scope": scope,
                "sha256": digest,
                "updated_at": datetime.now(timezone.utc),
            },
            upsert=True,
        )

    async def _store_sqlite_state(self, key, digest, snapshot):
        tables = snapshot.get("tables") or {}
        table_scopes = {
            table_name: state_table_scope(key, table_name)
            for table_name in tables
        }
        now = datetime.now(timezone.utc)
        # Table documents are versioned and the manifest points at one complete
        # version. A failed upload can therefore never mix new rows into an old
        # manifest, and readers only ever see a fully written snapshot.
        backup_id = uuid.uuid4().hex

        for table_name, table in tables.items():
            scope = table_scopes[table_name]
            document = {
                "_id": f"{key}::{backup_id}::{table_name}",
                "file": key,
                "backup_id": backup_id,
                "table": table_name,
                "scope": scope,
                "sql": table["sql"],
                "columns": table["columns"],
                "rows": table["rows"],
                "indexes": table["indexes"],
                "triggers": table["triggers"],
                "sha256": _table_hash(table),
                "updated_at": now,
            }
            await self._scope_db(scope)["state_tables"].replace_one(
                {"_id": document["_id"]}, document, upsert=True
            )

        for scope, database in self._scope_databases():
            await database["state_json"].delete_one({"_id": key})

        unique_scopes = set(table_scopes.values())
        manifest_scope = unique_scopes.pop() if len(unique_scopes) == 1 else "mixed"
        await self.state_files.replace_one(
            {"_id": key},
            {
                "_id": key,
                "kind": "sqlite",
                "scope": manifest_scope,
                "backup_id": backup_id,
                "tables": table_scopes,
                "sequences": snapshot.get("sequences") or [],
                "views": snapshot.get("views") or [],
                "user_version": int(snapshot.get("user_version") or 0),
                "sha256": digest,
                "updated_at": now,
            },
            upsert=True,
        )

        # Keep only the committed snapshot. Orphaned versions from an
        # interrupted upload are removed after the manifest is durable.
        for scope, database in self._scope_databases():
            await database["state_tables"].delete_many(
                {"file": key, "backup_id": {"$ne": backup_id}}
            )

    async def _backup_path(self, path, force=False):
        key = _state_key(path)
        data = await asyncio.to_thread(_read_consistent_state, path)
        digest = hashlib.sha256(data).hexdigest()
        if not force and self._state_hashes.get(key) == digest:
            return False

        if path.lower().endswith(".db"):
            snapshot = await asyncio.to_thread(_read_sqlite_snapshot_bytes, data)
            await self._store_sqlite_state(key, digest, snapshot)
        else:
            await self._store_json_state(key, digest, data)
        self._state_hashes[key] = digest
        return True

    async def backup_state(self, force=False):
        """Sync changed guild, user, and system state to their own databases."""
        changed = 0
        self.last_backup_errors = []
        for path in _discover_state_paths():
            try:
                if await self._backup_path(path, force=force):
                    changed += 1
            except Exception as exc:
                self.last_backup_errors.append(_state_key(path))
                print(f"[MongoState] backup failed for {_state_key(path)}: {exc}")
        self.last_state_sync_at = datetime.now(timezone.utc)
        return changed

    async def _restore_sqlite_manifest(self, key, manifest):
        table_docs = {}
        expected = manifest.get("tables") or {}
        query = {"file": key}
        if manifest.get("backup_id"):
            query["backup_id"] = manifest["backup_id"]
        for scope, database in self._scope_databases():
            async for document in database["state_tables"].find(query):
                table_name = document.get("table")
                if not table_name:
                    continue
                if expected.get(table_name) != scope:
                    continue
                if document.get("sql"):
                    table_docs[table_name] = document

        missing = sorted(set(expected) - set(table_docs))
        if missing:
            raise ValueError(
                "missing table data for " + ", ".join(missing[:5])
            )

        path = _safe_state_path(key)
        if not path:
            raise ValueError("unsafe state path")
        await asyncio.to_thread(
            _build_sqlite_snapshot, path, manifest, table_docs
        )

        def file_digest():
            with open(path, "rb") as restored_file:
                return hashlib.sha256(restored_file.read()).hexdigest()

        self._state_hashes[key] = await asyncio.to_thread(file_digest)

    async def _restore_json_manifest(self, key, manifest):
        scope = manifest.get("scope") or state_file_scope(key)
        document = await self._scope_db(scope)["state_json"].find_one({"_id": key})
        if not document or document.get("data") is None:
            raise ValueError("missing JSON data")
        data = bytes(document["data"])
        digest = hashlib.sha256(data).hexdigest()
        if document.get("sha256") and document["sha256"] != digest:
            raise ValueError("JSON checksum mismatch")

        path = _safe_state_path(key)
        if not path:
            raise ValueError("unsafe state path")
        os.makedirs(os.path.dirname(path), exist_ok=True)
        temp_path = f"{path}.restore-{os.getpid()}"
        with open(temp_path, "wb") as state_file:
            state_file.write(data)
            state_file.flush()
            os.fsync(state_file.fileno())
        _secure_file(temp_path)
        os.replace(temp_path, path)
        _secure_file(path)
        self._state_hashes[key] = digest

    async def _restore_manifest(self, document):
        key = str(document.get("_id", ""))
        if not key:
            return False
        kind = document.get("kind")
        if kind == "sqlite":
            await self._restore_sqlite_manifest(key, document)
            return True
        if kind == "json":
            await self._restore_json_manifest(key, document)
            return True
        return False

    async def restore_state(self):
        """Restore all online settings before any bot cogs open their DBs."""
        restored = 0
        manifests = await self.state_files.find(
            {"kind": {"$in": ["sqlite", "json"]}, "data": {"$exists": False}}
        ).to_list(length=None)
        for document in manifests:
            try:
                if await self._restore_manifest(document):
                    restored += 1
            except Exception as exc:
                print(
                    f"[MongoState] restore failed for {document.get('_id')}: {exc}"
                )

        # One-time migration from the old whole-file blobs. New manifests are
        # written immediately after the files are restored, then the old blob
        # is replaced so personal data no longer remains in the system DB.
        legacy = await self.state_files.find(
            {"data": {"$exists": True}}
        ).to_list(length=None)
        legacy_restored = 0
        for document in legacy:
            key = str(document.get("_id", ""))
            path = _safe_state_path(key)
            data = document.get("data")
            if not path or data is None:
                continue
            data = bytes(data)
            digest = hashlib.sha256(data).hexdigest()
            if document.get("sha256") and document["sha256"] != digest:
                print(f"[MongoState] skipped corrupt remote state: {key}")
                continue
            if key.lower().endswith(".json"):
                try:
                    json.loads(data.decode("utf-8-sig"))
                except (UnicodeDecodeError, json.JSONDecodeError):
                    print(f"[MongoState] skipped invalid remote JSON: {key}")
                    continue
            os.makedirs(os.path.dirname(path), exist_ok=True)
            temp_path = f"{path}.restore-{os.getpid()}"
            with open(temp_path, "wb") as state_file:
                state_file.write(data)
                state_file.flush()
                os.fsync(state_file.fileno())
            _secure_file(temp_path)
            os.replace(temp_path, path)
            _secure_file(path)
            self._state_hashes[key] = digest
            legacy_restored += 1

        if legacy_restored:
            # Replace each old blob with split guild/user/system documents.
            await self.backup_state(force=True)
            restored += legacy_restored

        # Import backups made by the previous implementation once. This keeps
        # existing guild settings when the new online state store is enabled.
        if not manifests and not legacy:
            legacy_docs = await self._sqlite_backup.find({}).to_list(length=None)
            imported = 0
            for document in legacy_docs:
                name = os.path.basename(str(document.get("_id", "")))
                path = _safe_state_path(f"db/{name}")
                data = document.get("data")
                if not path or not name.endswith(".db") or data is None:
                    continue
                os.makedirs(os.path.dirname(path), exist_ok=True)
                with open(path, "wb") as state_file:
                    state_file.write(bytes(data))
                _secure_file(path)
                imported += 1
            if imported:
                await self.backup_state(force=True)
                if not self.last_backup_errors:
                    await self._sqlite_backup.delete_many({})
                restored += imported
        return restored

    # Compatibility wrappers for older callers.
    async def backup_sqlite(self, db_path: str = None):
        if db_path:
            return 1 if await self._backup_path(db_path) else 0
        return await self.backup_state()

    async def restore_sqlite(self, db_path: str = None):
        if db_path:
            key = _state_key(db_path)
            document = await self.state_files.find_one({"_id": key})
            if not document:
                return 0
            if await self._restore_manifest(document):
                return 1
            return 0
        return await self.restore_state()
