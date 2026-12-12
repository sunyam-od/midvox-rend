import importlib.util
import os
import sqlite3
import sys
import tempfile
import types
import unittest
from pathlib import Path

# The focused test environment may not have Motor installed. The helpers under
# test are synchronous and do not create a client, so a tiny import stub is
# enough to load the module.
if "motor.motor_asyncio" not in sys.modules:
    motor = types.ModuleType("motor")
    motor_asyncio = types.ModuleType("motor.motor_asyncio")
    motor_asyncio.AsyncIOMotorClient = object
    motor.motor_asyncio = motor_asyncio
    sys.modules.setdefault("motor", motor)
    sys.modules.setdefault("motor.motor_asyncio", motor_asyncio)

source = Path(__file__).resolve().parents[1] / "utils/mongo.py"
spec = importlib.util.spec_from_file_location("mongo_state_test", source)
mongo = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mongo)


class StateScopeTests(unittest.TestCase):
    def test_guild_and_user_files_are_separated(self):
        self.assertEqual(mongo.state_file_scope("db/prefix.db"), "guild")
        self.assertEqual(mongo.state_file_scope("db/leveling.db"), "guild")
        self.assertEqual(mongo.state_file_scope("db/afk.db"), "user")
        self.assertEqual(mongo.state_file_scope("jsondb/birthdays.json"), "user")
        self.assertEqual(mongo.state_file_scope("db/stats.db"), "system")
        self.assertEqual(
            mongo.state_table_scope("db/leveling.db", "user_xp"), "user"
        )
        self.assertEqual(
            mongo.state_table_scope("db/leveling.db", "leveling_settings"),
            "guild",
        )
        self.assertEqual(
            mongo.state_table_scope(
                "db/invite.db", "invites_1419729237480575070"
            ),
            "user",
        )
        self.assertEqual(
            mongo.state_table_scope("db/invite.db", "logging"), "guild"
        )


class SqliteRoundTripTests(unittest.TestCase):
    def test_split_tables_rebuild_with_data_indexes_and_sequence(self):
        with tempfile.TemporaryDirectory() as folder:
            source_path = Path(folder) / "leveling.db"
            target_path = Path(folder) / "restored.db"
            connection = sqlite3.connect(source_path)
            try:
                connection.executescript(
                    """
                    CREATE TABLE guild_settings (
                        guild_id INTEGER PRIMARY KEY AUTOINCREMENT,
                        welcome TEXT NOT NULL
                    );
                    CREATE TABLE user_xp (
                        guild_id INTEGER NOT NULL,
                        user_id INTEGER NOT NULL,
                        xp INTEGER NOT NULL DEFAULT 0,
                        PRIMARY KEY (guild_id, user_id)
                    );
                    CREATE INDEX user_xp_xp_idx ON user_xp (xp DESC);
                    CREATE TRIGGER user_xp_positive
                    AFTER INSERT ON user_xp
                    WHEN NEW.xp < 0
                    BEGIN
                        UPDATE user_xp SET xp = 0 WHERE rowid = NEW.rowid;
                    END;
                    """
                )
                connection.execute(
                    "INSERT INTO guild_settings (guild_id, welcome) VALUES (?, ?)",
                    (42, "Hello"),
                )
                connection.execute(
                    "INSERT INTO user_xp (guild_id, user_id, xp) VALUES (?, ?, ?)",
                    (42, 9001, 17),
                )
                connection.commit()
            finally:
                connection.close()

            snapshot = mongo._read_sqlite_snapshot(str(source_path))
            table_scopes = {
                table: mongo.state_table_scope("db/leveling.db", table)
                for table in snapshot["tables"]
            }
            self.assertEqual(table_scopes["guild_settings"], "guild")
            self.assertEqual(table_scopes["user_xp"], "user")

            manifest = {
                "tables": table_scopes,
                "sequences": snapshot["sequences"],
                "views": snapshot["views"],
                "user_version": snapshot["user_version"],
            }
            mongo._build_sqlite_snapshot(
                str(target_path), manifest, snapshot["tables"]
            )

            restored = sqlite3.connect(target_path)
            try:
                self.assertEqual(
                    restored.execute(
                        "SELECT guild_id, welcome FROM guild_settings"
                    ).fetchall(),
                    [(42, "Hello")],
                )
                self.assertEqual(
                    restored.execute(
                        "SELECT guild_id, user_id, xp FROM user_xp"
                    ).fetchall(),
                    [(42, 9001, 17)],
                )
                self.assertEqual(
                    restored.execute(
                        "SELECT seq FROM sqlite_sequence WHERE name = 'guild_settings'"
                    ).fetchone(),
                    (42,),
                )
                self.assertEqual(
                    restored.execute(
                        "SELECT name FROM sqlite_master WHERE type='index' AND name='user_xp_xp_idx'"
                    ).fetchone(),
                    ("user_xp_xp_idx",),
                )
                self.assertEqual(
                    restored.execute(
                        "SELECT name FROM sqlite_master WHERE type='trigger' AND name='user_xp_positive'"
                    ).fetchone(),
                    ("user_xp_positive",),
                )
            finally:
                restored.close()


if __name__ == "__main__":
    unittest.main()
